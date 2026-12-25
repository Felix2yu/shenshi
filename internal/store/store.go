// Package store 负责「慎始」的持久化：SQLite 连接、表结构、种子数据与全部查询。
package store

import (
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	_ "modernc.org/sqlite" // pure-Go SQLite 驱动，无需 cgo
)

// Options 描述数据目录的布局。留空的目录按数据文件所在目录推导。
type Options struct {
	AttachmentDir string // 附件存放目录
	BackupDir     string // 自动备份存放目录
}

// Store 封装数据库句柄。
type Store struct {
	db            *sql.DB
	attachmentDir string
	backupDir     string

	// now 仅测试注入固定时间，保证导出结果可复现；为 nil 时使用 model.Now。
	now func() string

	hookMu sync.RWMutex
	hooks  []EventHook

	// srcCur 是当前生效的活动来源，由 SetActivitySource 在入口处设置。
	// 自带锁：HTTP 请求、日历同步、后台任务会并发写同一列。
	srcMu  sync.RWMutex
	srcCur string
}

// EventHook 是数据变更的观察者。kind 形如 task.created，payload 依 kind 而定
// （目前任务事件统一传 *model.Task）。钩子不得阻塞：实现方自行异步化。
type EventHook func(kind string, payload any)

// Open 打开（必要时创建）数据库并完成迁移与首次种子数据写入。
func Open(path string) (*Store, error) {
	return OpenWith(path, Options{})
}

// OpenWith 与 Open 相同，但允许指定附件与备份目录。
func OpenWith(path string, opt Options) (*Store, error) {
	if path == "" {
		path = filepath.Join("data", "shenshi.db")
	}
	base := filepath.Dir(path)
	if base == "" || base == "." {
		base = "data"
	}
	dsn := fmt.Sprintf("file:%s?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=foreign_keys(ON)", path)
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("打开数据库失败: %w", err)
	}
	// SQLite 写入串行化；保留少量连接以支撑并发读，写冲突由 busy_timeout 兜底。
	db.SetMaxOpenConns(4)
	db.SetMaxIdleConns(4)
	db.SetConnMaxLifetime(0)
	if err := db.Ping(); err != nil {
		return nil, fmt.Errorf("连接数据库失败: %w", err)
	}
	s := &Store{
		db:            db,
		attachmentDir: orDefault(opt.AttachmentDir, filepath.Join(base, "attachments")),
		backupDir:     orDefault(opt.BackupDir, filepath.Join(base, "backups")),
	}
	if err := s.migrate(); err != nil {
		return nil, err
	}
	if err := s.seed(); err != nil {
		return nil, err
	}
	// 目录不存在时立刻建好，避免第一次上传/备份才失败。
	if err := os.MkdirAll(s.attachmentDir, 0o755); err != nil {
		return nil, fmt.Errorf("创建附件目录失败: %w", err)
	}
	if err := os.MkdirAll(s.backupDir, 0o755); err != nil {
		return nil, fmt.Errorf("创建备份目录失败: %w", err)
	}
	// 撤销槽位是惰性过期的，进程重启后没人再来读它，这里主动清一次，
	// 免得上次退出前删掉的任务，附件文件一直挂在磁盘上。
	if err := s.expireUndo(); err != nil {
		return nil, fmt.Errorf("清理撤销槽位失败: %w", err)
	}
	return s, nil
}

func orDefault(v, fallback string) string {
	if strings.TrimSpace(v) == "" {
		return fallback
	}
	return v
}

// OpenForExport 打开数据库用于导出，与 Open 的区别只有一点：不执行迁移与种子写入，
// 也不创建任何目录。
//
// 导出子命令会在应用运行时被外部备份工具（docker exec）触发：表结构升级只应由应用
// 进程自己执行，一个"顺手打开数据库"的导出进程不该把 schema 改了，更不该与正在
// 运行的应用抢写。数据文件不存在时直接报错——那是路径配错，不是需要新建一个空库。
func OpenForExport(path string, opt Options) (*Store, error) {
	if path == "" {
		path = filepath.Join("data", "shenshi.db")
	}
	if _, err := os.Stat(path); err != nil {
		return nil, fmt.Errorf("数据文件不可用: %w", err)
	}
	base := filepath.Dir(path)
	if base == "" || base == "." {
		base = "data"
	}
	// 不设置 journal_mode：连接不应改写库的头部；已有的 WAL 数据照常读取。
	dsn := fmt.Sprintf("file:%s?_pragma=busy_timeout(5000)", path)
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("打开数据库失败: %w", err)
	}
	// 导出是顺序读，一条连接足够，避免多余连接各自开 -shm 句柄。
	db.SetMaxOpenConns(1)
	if err := db.Ping(); err != nil {
		db.Close()
		return nil, fmt.Errorf("连接数据库失败: %w", err)
	}
	return &Store{
		db:            db,
		attachmentDir: orDefault(opt.AttachmentDir, filepath.Join(base, "attachments")),
		backupDir:     orDefault(opt.BackupDir, filepath.Join(base, "backups")),
	}, nil
}

// AttachmentDir 返回附件存放目录。
func (s *Store) AttachmentDir() string { return s.attachmentDir }

// BackupDir 返回自动备份存放目录。
func (s *Store) BackupDir() string { return s.backupDir }

// OnEvent 注册一个变更观察者。钩子内不应执行耗时操作。
func (s *Store) OnEvent(fn EventHook) {
	if fn == nil {
		return
	}
	s.hookMu.Lock()
	s.hooks = append(s.hooks, fn)
	s.hookMu.Unlock()
}

// emit 向所有观察者广播一次变更。单个钩子 panic 不影响其它钩子与主流程。
func (s *Store) emit(kind string, payload any) {
	s.hookMu.RLock()
	hooks := make([]EventHook, len(s.hooks))
	copy(hooks, s.hooks)
	s.hookMu.RUnlock()
	for _, fn := range hooks {
		func() {
			defer func() { _ = recover() }()
			fn(kind, payload)
		}()
	}
}

// Close 关闭数据库。
func (s *Store) Close() error { return s.db.Close() }

const schema = `
CREATE TABLE IF NOT EXISTS folders (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  parent_id  INTEGER REFERENCES folders(id) ON DELETE SET NULL,
  name       TEXT    NOT NULL,
  color      TEXT    NOT NULL DEFAULT '#8a7c66',
  icon       TEXT    NOT NULL DEFAULT 'folder',
  sort_order INTEGER NOT NULL DEFAULT 0,
  collapsed  INTEGER NOT NULL DEFAULT 0,
  archived   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS lists (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  folder_id  INTEGER REFERENCES folders(id) ON DELETE SET NULL,
  name       TEXT    NOT NULL,
  color      TEXT    NOT NULL DEFAULT '#b4553d',
  icon       TEXT    NOT NULL DEFAULT 'list',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_inbox   INTEGER NOT NULL DEFAULT 0,
  archived   INTEGER NOT NULL DEFAULT 0,
  starred    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id     INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  title       TEXT    NOT NULL,
  notes       TEXT    NOT NULL DEFAULT '',
  status      TEXT    NOT NULL DEFAULT 'todo',
  priority    INTEGER NOT NULL DEFAULT 0,
  start_date  TEXT,
  due_date    TEXT,
  due_time    TEXT,
  end_time    TEXT,
  url         TEXT    NOT NULL DEFAULT '',
  reminders   TEXT    NOT NULL DEFAULT '[]',
  repeat_rule TEXT,
  repeat_from TEXT    NOT NULL DEFAULT 'due',
  important   INTEGER NOT NULL DEFAULT 0,
  urgent      INTEGER NOT NULL DEFAULT 0,
  pinned      INTEGER NOT NULL DEFAULT 0,
  starred     INTEGER NOT NULL DEFAULT 0,
  archived    INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  version      INTEGER NOT NULL DEFAULT 1,
  sort_order  REAL    NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_list   ON tasks(list_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_due    ON tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_pinned ON tasks(pinned);
CREATE INDEX IF NOT EXISTS idx_tasks_starred ON tasks(starred);

CREATE TABLE IF NOT EXISTS subtasks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  parent_id  INTEGER REFERENCES subtasks(id) ON DELETE CASCADE,
  title      TEXT    NOT NULL,
  due_date   TEXT,
  reminders  TEXT    NOT NULL DEFAULT '[]',
  done       INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_subtasks_task ON subtasks(task_id);

-- 任务间关联：related 互相引用（对称），blocked_by 依赖阻塞（有向，task_id 依赖对方）。
CREATE TABLE IF NOT EXISTS task_links (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id        INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  linked_task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  kind           TEXT    NOT NULL DEFAULT 'related',
  created_at     TEXT    NOT NULL,
  UNIQUE(task_id, linked_task_id, kind)
);
CREATE INDEX IF NOT EXISTS idx_task_links_task  ON task_links(task_id);
CREATE INDEX IF NOT EXISTS idx_task_links_other ON task_links(linked_task_id);

CREATE TABLE IF NOT EXISTS tags (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL UNIQUE,
  color      TEXT    NOT NULL DEFAULT '#6b7f6e',
  created_at TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS task_tags (
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  tag_id  INTEGER NOT NULL REFERENCES tags(id)  ON DELETE CASCADE,
  PRIMARY KEY (task_id, tag_id)
);

CREATE TABLE IF NOT EXISTS focus_sessions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id    INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  minutes    INTEGER NOT NULL DEFAULT 0,
  started_at TEXT    NOT NULL,
  ended_at   TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS reviews (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  date       TEXT    NOT NULL UNIQUE,
  mood       TEXT    NOT NULL DEFAULT '',
  wins       TEXT    NOT NULL DEFAULT '',
  blockers   TEXT    NOT NULL DEFAULT '',
  tomorrow   TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL,
  updated_at TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- 习惯：需要「日复一日」坚持的事，与一次性任务分开建模。
CREATE TABLE IF NOT EXISTS habits (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  icon       TEXT    NOT NULL DEFAULT 'habit',
  color      TEXT    NOT NULL DEFAULT '#6b7f6e',
  cadence    TEXT    NOT NULL DEFAULT 'daily',   -- daily | weekly
  weekdays   TEXT    NOT NULL DEFAULT '',        -- weekly 时生效，如 '1,3,5'（0=周日）
  target     INTEGER NOT NULL DEFAULT 1,         -- 单次达标所需打卡次数
  start_date TEXT    NOT NULL,                   -- 起始日，之前的日期不参与统计与缺卡
  note       TEXT    NOT NULL DEFAULT '',
  archived   INTEGER NOT NULL DEFAULT 0,
  sort_order REAL    NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL,
  updated_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_habits_archived ON habits(archived);

-- 打卡流水：一天一行，(habit_id, day) 唯一，count 为当天次数。
CREATE TABLE IF NOT EXISTS habit_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  habit_id   INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  day        TEXT    NOT NULL,
  count      INTEGER NOT NULL DEFAULT 1,
  note       TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL,
  UNIQUE(habit_id, day)
);
CREATE INDEX IF NOT EXISTS idx_habit_logs_habit ON habit_logs(habit_id, day);

-- 提醒投递台账：fired_at 非空表示已回执（永久静默）；
-- snoozed_until 表示「稍后提醒」的到期时刻，到期前不投递、到期后重新出现。
CREATE TABLE IF NOT EXISTS reminder_log (
  task_id        INTEGER NOT NULL,
  fire_at        TEXT    NOT NULL,
  fired_at       TEXT    NOT NULL,
  snoozed_until  TEXT,
  PRIMARY KEY (task_id, fire_at)
);

-- 推送台账：服务端经 Apprise 推到外部渠道（手机等）的记录。
-- 与 reminder_log 分开记：页面内的提醒中心走「用户处理才回执」，
-- 推送这边只关心「这条有没有已经推出去过」，两条账本互不干扰。
CREATE TABLE IF NOT EXISTS push_log (
  key      TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  ok       INTEGER NOT NULL DEFAULT 0,
  error    TEXT    NOT NULL DEFAULT '',
  sent_at  TEXT    NOT NULL
);

-- Web Push 订阅（iOS 16.4+ 需先添加到主屏幕）。
-- 一个设备一条：endpoint 由浏览器生成且唯一，重复订阅按 endpoint 覆盖。
-- 订阅失效（410 Gone）时删掉整行——留着只会让每次推送都白等一次超时。
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint  TEXT PRIMARY KEY,
  p256dh    TEXT NOT NULL,
  auth      TEXT NOT NULL,
  ua        TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  last_ok_at TEXT NOT NULL DEFAULT ''
);

-- 附件：元数据在库里，内容落在数据目录下的 attachments/。
-- 只存相对文件名，换机器时整个数据目录拷走即可。
CREATE TABLE IF NOT EXISTS attachments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  name       TEXT    NOT NULL,
  file       TEXT    NOT NULL,
  size       INTEGER NOT NULL DEFAULT 0,
  mime       TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attachments_task ON attachments(task_id);

-- 出站 Webhook：把库里的变更推给外部系统，让「慎始」不必长成一座孤岛。
CREATE TABLE IF NOT EXISTS webhooks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL DEFAULT '',
  url        TEXT    NOT NULL,
  secret     TEXT    NOT NULL DEFAULT '',
  events     TEXT    NOT NULL DEFAULT '[]',
  enabled    INTEGER NOT NULL DEFAULT 1,
  created_at TEXT    NOT NULL,
  updated_at TEXT    NOT NULL
);

-- 投递台账：只留最近若干条，用于排查「为什么没收到」。
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  webhook_id INTEGER NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE,
  event      TEXT    NOT NULL,
  code       INTEGER NOT NULL DEFAULT 0,
  ok         INTEGER NOT NULL DEFAULT 0,
  error      TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_deliveries_hook ON webhook_deliveries(webhook_id, id DESC);

-- 模板任务：把「每周例会」这类反复要做的事存成底稿，一键铺开成真正的任务。
CREATE TABLE IF NOT EXISTS task_templates (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  title       TEXT    NOT NULL,
  notes       TEXT    NOT NULL DEFAULT '',
  list_id     INTEGER REFERENCES lists(id) ON DELETE SET NULL,
  priority    INTEGER NOT NULL DEFAULT 0,
  due_offset  INTEGER,                            -- 相对创建日的天数偏移，空表示不带日期
  due_time    TEXT,
  reminders   TEXT    NOT NULL DEFAULT '[]',
  repeat_rule TEXT,
  important   INTEGER NOT NULL DEFAULT 0,
  urgent      INTEGER NOT NULL DEFAULT 0,
  tag_ids     TEXT    NOT NULL DEFAULT '[]',
  subtasks    TEXT    NOT NULL DEFAULT '[]',      -- JSON 字符串数组
  sort_order  REAL    NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);

-- CalDAV 变更日志：为 RFC 6578 增量同步提供单调递增的序号。
CREATE TABLE IF NOT EXISTS caldav_changes (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  collection TEXT    NOT NULL,                    -- events | todos
  uid        TEXT    NOT NULL,
  task_id    INTEGER,
  deleted    INTEGER NOT NULL DEFAULT 0,
  changed_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_caldav_collection ON caldav_changes(collection, seq);

-- 保存下来的筛选条件：把「高优先级 + 本周 + 某标签」这类组合留在侧栏，一次点击即回到现场。
CREATE TABLE IF NOT EXISTS saved_filters (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  query      TEXT    NOT NULL,
  sort_order REAL    NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL
);

-- 操作历史：只记「值得回看」的动作（创建 / 完成 / 删除 / 移动 …），
-- 不做逐字段流水账，否则改一次标题就刷一屏。
CREATE TABLE IF NOT EXISTS activities (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT    NOT NULL,
  task_id    INTEGER,
  title      TEXT    NOT NULL DEFAULT '',
  detail     TEXT    NOT NULL DEFAULT '',
  source     TEXT    NOT NULL DEFAULT 'web',
  created_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activities_id ON activities(id DESC);

-- 撤销槽位：只保留最近一次可撤销的删除。整行备份成 JSON，附件文件暂缓清理，
-- 撤销时按原存储名挂回去；槽位被顶替时才真正删除文件。
CREATE TABLE IF NOT EXISTS undo_slot (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  label      TEXT    NOT NULL DEFAULT '',
  payload    TEXT    NOT NULL DEFAULT '[]',
  files      TEXT    NOT NULL DEFAULT '[]',
  created_at TEXT    NOT NULL
);
`

// 增量迁移：schema 里全是 CREATE TABLE IF NOT EXISTS，对已经建好的老库不会补列。
// 这里逐条 ALTER，缺哪列补哪列，让升级不需要手工改库。
var addColumns = []struct{ table, column, ddl string }{
	{"folders", "parent_id", `ALTER TABLE folders ADD COLUMN parent_id INTEGER REFERENCES folders(id) ON DELETE SET NULL`},
	{"folders", "archived", `ALTER TABLE folders ADD COLUMN archived INTEGER NOT NULL DEFAULT 0`},
	{"lists", "archived", `ALTER TABLE lists ADD COLUMN archived INTEGER NOT NULL DEFAULT 0`},
	{"lists", "starred", `ALTER TABLE lists ADD COLUMN starred INTEGER NOT NULL DEFAULT 0`},
	{"tasks", "start_date", `ALTER TABLE tasks ADD COLUMN start_date TEXT`},
	{"tasks", "url", `ALTER TABLE tasks ADD COLUMN url TEXT NOT NULL DEFAULT ''`},
	{"tasks", "repeat_from", `ALTER TABLE tasks ADD COLUMN repeat_from TEXT NOT NULL DEFAULT 'due'`},
	{"tasks", "pinned", `ALTER TABLE tasks ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0`},
	{"tasks", "starred", `ALTER TABLE tasks ADD COLUMN starred INTEGER NOT NULL DEFAULT 0`},
	{"tasks", "estimate_minutes", `ALTER TABLE tasks ADD COLUMN estimate_minutes INTEGER NOT NULL DEFAULT 0`},
	{"tasks", "progress", `ALTER TABLE tasks ADD COLUMN progress INTEGER NOT NULL DEFAULT 0`},
	{"tasks", "archived", `ALTER TABLE tasks ADD COLUMN archived INTEGER NOT NULL DEFAULT 0`},
	{"subtasks", "parent_id", `ALTER TABLE subtasks ADD COLUMN parent_id INTEGER REFERENCES subtasks(id) ON DELETE CASCADE`},
	{"subtasks", "due_date", `ALTER TABLE subtasks ADD COLUMN due_date TEXT`},
	{"subtasks", "reminders", `ALTER TABLE subtasks ADD COLUMN reminders TEXT NOT NULL DEFAULT '[]'`},
	{"reminder_log", "snoozed_until", `ALTER TABLE reminder_log ADD COLUMN snoozed_until TEXT`},
	// 绝对时刻提醒：与 reminders 的「提前 N 分钟」是两条独立的路。
	{"tasks", "remind_at", `ALTER TABLE tasks ADD COLUMN remind_at TEXT`},
	// 新建幂等：客户端生成的 id，重放与重试靠它去重。
	{"tasks", "client_id", `ALTER TABLE tasks ADD COLUMN client_id TEXT`},
	// 单调版本号：updated_at 只到秒，同一秒内的两次改动作不出差别，
	// 拿它当并发控制的版本号等于没控。version 每次写入自增，不受时钟影响。
	{"tasks", "version", `ALTER TABLE tasks ADD COLUMN version INTEGER NOT NULL DEFAULT 1`},
	// 活动来源：这条改动是谁做的（网页 / 日历同步 / 导入 / 接口）。
	// 老记录留空，读取时按 web 兜底——升级不该让用户看到一片空白。
	{"activities", "source", `ALTER TABLE activities ADD COLUMN source TEXT NOT NULL DEFAULT 'web'`},
}

func (s *Store) migrate() error {
	if _, err := s.db.Exec(schema); err != nil {
		return fmt.Errorf("初始化表结构失败: %w", err)
	}
	for _, c := range addColumns {
		if err := s.ensureColumn(c.table, c.column, c.ddl); err != nil {
			return err
		}
	}
	// 索引必须在补列之后建：老库的 tasks 表上还没有 client_id，
	// 放进 schema 会让整段建表语句直接失败。
	// 部分唯一索引（WHERE ... IS NOT NULL）：client_id 留空时不该互相占坑。
	if _, err := s.db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_client ON tasks(client_id) WHERE client_id IS NOT NULL`); err != nil {
		return fmt.Errorf("建立新建幂等索引失败: %w", err)
	}
	return nil
}

// ensureColumn 在列不存在时执行 ALTER。SQLite 没有 ADD COLUMN IF NOT EXISTS，
// 只能先问 PRAGMA table_info。
func (s *Store) ensureColumn(table, column, ddl string) error {
	rows, err := s.db.Query(`PRAGMA table_info(` + table + `)`)
	if err != nil {
		return err
	}
	found := false
	for rows.Next() {
		var cid int
		var name, ctype string
		var notnull, pk int
		var dflt sql.NullString
		if err := rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk); err != nil {
			rows.Close()
			return err
		}
		if name == column {
			found = true
		}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	rows.Close()
	if found {
		return nil
	}
	if _, err := s.db.Exec(ddl); err != nil {
		return fmt.Errorf("为 %s 补列 %s 失败: %w", table, column, err)
	}
	return nil
}

// seedTask / seedList / seedFolder 描述初始数据的形状。
type seedTask struct {
	title     string
	notes     string
	priority  int
	due       string
	dueTime   string
	important bool
	urgent    bool
	tags      []string
	subs      []string
}

type seedList struct {
	name  string
	color string
	icon  string
	tasks []seedTask
}

type seedFolder struct {
	name  string
	color string
	icon  string
	lists []seedList
}

// seed 仅在数据库为空时写入一套带有「慎始」理念的初始数据，
// 让用户第一次打开就能看到一个有结构、可上手的起点。
func (s *Store) seed() error {
	var n int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM lists`).Scan(&n); err != nil {
		return err
	}
	if n > 0 {
		return nil
	}

	now := time.Now()
	today := now.Format("2006-01-02")
	tomorrow := now.AddDate(0, 0, 1).Format("2006-01-02")
	in3 := now.AddDate(0, 0, 3).Format("2006-01-02")

	folders := []seedFolder{
		{name: "工作", color: "#b4553d", icon: "briefcase", lists: []seedList{
			{name: "项目推进", color: "#b4553d", icon: "target", tasks: []seedTask{
				{title: "梳理「慎始」v1 的需求边界", notes: "把「慎始而敬终」落到可交付的功能清单上。\n- 任务创建与编辑\n- 清单分组\n- 智能提醒", priority: 3, due: today, dueTime: "10:00", important: true, urgent: true, tags: []string{"规划"}, subs: []string{"对齐参考产品的功能结构", "确定首版范围"}},
				{title: "评审交互稿并给出意见", priority: 2, due: tomorrow, dueTime: "14:30", important: true, tags: []string{"协作"}},
				{title: "输出季度复盘材料", priority: 1, due: in3, important: false, tags: []string{"汇报"}},
			}},
			{name: "会议与沟通", color: "#8a6d3b", icon: "users", tasks: []seedTask{
				{title: "周会前同步本周计划", priority: 2, due: today, dueTime: "09:20", urgent: true, tags: []string{"协作"}},
			}},
		}},
		{name: "生活", color: "#6b7f6e", icon: "home", lists: []seedList{
			{name: "个人事务", color: "#6b7f6e", icon: "user", tasks: []seedTask{
				{title: "预约体检", priority: 1, due: in3, tags: []string{"健康"}},
				{title: "读《礼记》选注 · 学记篇", notes: "「善问者如攻坚木，先其易者，后其节目。」", priority: 0, tags: []string{"阅读"}},
			}},
		}},
	}

	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	ts := modelNow()

	// 收集箱：所有未归类想法的第一落点，也是「慎始」的起点。
	if _, err := tx.Exec(`INSERT INTO lists(folder_id, name, color, icon, sort_order, is_inbox, created_at) VALUES(NULL,?,?,?,0,1,?)`,
		"收集箱", "#8a8f98", "inbox", ts); err != nil {
		return err
	}

	tagIDs := map[string]int64{}
	for _, f := range folders {
		res, err := tx.Exec(`INSERT INTO folders(name, color, icon, sort_order, collapsed, created_at) VALUES(?,?,?,?,0,?)`,
			f.name, f.color, f.icon, len(folders), ts)
		if err != nil {
			return err
		}
		fid, _ := res.LastInsertId()
		for _, l := range f.lists {
			res, err := tx.Exec(`INSERT INTO lists(folder_id, name, color, icon, sort_order, created_at) VALUES(?,?,?,?,?,?)`,
				fid, l.name, l.color, l.icon, 0, ts)
			if err != nil {
				return err
			}
			lid, _ := res.LastInsertId()
			for i, t := range l.tasks {
				var due interface{}
				if t.due != "" {
					due = t.due
				}
				var dueTime interface{}
				if t.dueTime != "" {
					dueTime = t.dueTime
				}
				res, err := tx.Exec(`INSERT INTO tasks(list_id, title, notes, status, priority, due_date, due_time, reminders, important, urgent, sort_order, created_at, updated_at)
					VALUES(?,?,?,'todo',?,?,?,'[]',?,?,?,?,?)`,
					lid, t.title, t.notes, t.priority, due, dueTime, boolInt(t.important), boolInt(t.urgent), float64(i)*1024, ts, ts)
				if err != nil {
					return err
				}
				tid, _ := res.LastInsertId()
				for j, sub := range t.subs {
					if _, err := tx.Exec(`INSERT INTO subtasks(task_id, title, done, sort_order) VALUES(?,?,0,?)`, tid, sub, j); err != nil {
						return err
					}
				}
				for _, name := range t.tags {
					id, ok := tagIDs[name]
					if !ok {
						colors := []string{"#b4553d", "#6b7f6e", "#8a6d3b", "#5c6b8a", "#7a5c7a"}
						res, err := tx.Exec(`INSERT OR IGNORE INTO tags(name, color, created_at) VALUES(?,?,?)`,
							name, colors[len(tagIDs)%len(colors)], ts)
						if err != nil {
							return err
						}
						_ = res
						if err := tx.QueryRow(`SELECT id FROM tags WHERE name=?`, name).Scan(&id); err != nil {
							return err
						}
						tagIDs[name] = id
					}
					if _, err := tx.Exec(`INSERT OR IGNORE INTO task_tags(task_id, tag_id) VALUES(?,?)`, tid, id); err != nil {
						return err
					}
				}
			}
		}
	}
	// 收集箱中的「待澄清」事项：先记下来，再决定归属——这是慎始的第一步。
	var inboxID int64
	if err := tx.QueryRow(`SELECT id FROM lists WHERE is_inbox=1`).Scan(&inboxID); err != nil {
		return err
	}
	inboxTasks := []seedTask{
		{title: "把「年度目标」拆成可执行的第一步", notes: "《礼记·中庸》：凡事豫则立，不豫则废。", priority: 2, important: true},
		{title: "整理本周收到的灵感与待办", priority: 0},
	}
	for i, t := range inboxTasks {
		if _, err := tx.Exec(`INSERT INTO tasks(list_id, title, notes, status, priority, reminders, important, urgent, sort_order, created_at, updated_at)
			VALUES(?,?,?,'todo',?,'[0]',?,0,?,?,?)`,
			inboxID, t.title, t.notes, t.priority, boolInt(t.important), float64(i)*1024, ts, ts); err != nil {
			return err
		}
	}

	return tx.Commit()
}

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func modelNow() string { return time.Now().Format(time.RFC3339) }
