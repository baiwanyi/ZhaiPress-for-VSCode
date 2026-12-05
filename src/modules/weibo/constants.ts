/**
 * 微博模块统一常量：路径、端点、请求参数、白名单与展示文案集中在此，供模块内各层共用。
 * 复用约定：协议方法名取 @shared/types/weiboMethods 的 WEIBO_METHODS，跨端契约取 @shared/types/weibo；
 * 本文件只放静态字面量，不放运行时状态或依赖环境变量的值。
 * 关键约束：端点与白名单变动只改这一处；缓存目录名变更等于旧缓存失效；外链与图片地址使用前仍须经白名单校验。
 */
import type { WeiboFeedSource, WeiboHotRankTab } from '@shared/types/weibo'
import { WEIBO_METHODS } from '@shared/types/weiboMethods'

/** 缓存来源键：四个来源共用一份缓存文件，各自一个顶层字段 */
export type WeiboCacheKey = 'groups' | 'hotRank' | 'emoticons' | 'profile'


// ===== 路径与文件 =====

/** 微博文档在存储根下的一级目录名 */
export const WEIBO_DIR = 'weibo'

/** 微博缓存目录名：位于 weibo/ 下，以点开头避免与用户文档混在一起 */
export const WEIBO_CACHE_DIR = '.cache'

// ===== 网页地址与端点 =====

/** 网页端基址：站内页面与 ajax 共用 */
export const WEIBO_WEB_ORIGIN = 'https://weibo.com'

/** 官网 Referer：ajax 与图床都按它判断来源 */
export const WEIBO_WEB_REFERER = 'https://weibo.com/'

/**
 * 允许打开的外链主机：微博主站与其子域，外加新浪短链服务 t.cn。
 * 关键约束：末尾精确匹配，避免 sub.weibo.com.evil.com 绕过；weibo/openPost 的校验只认这一份。
 */
export const WEIBO_ALLOWED_EXTERNAL_HOSTS = ['weibo.com', 'www.weibo.com', 'm.weibo.cn', 't.cn'] as const

/** 图床基址：只有 pid 时用它拼原图直链 */
export const WEIBO_IMAGE_ORIGIN = 'https://wx1.sinaimg.cn'

/** 图床上传基址：发表框先把本地图片传到这里换 pid，再由发布接口引用 */
export const WEIBO_PIC_UPLOAD_ORIGIN = 'https://picupload.weibo.com'

/**
 * 图床上传端点：不需要签名参数。
 * 关键约束：元数据全在 query、body 直接放图片字节（application/octet-stream）；
 * 成功回包形如 {code:'A00006', data:{pics:{pic_1:{pid}}}}。
 */
export const WEIBO_PIC_UPLOAD_PATH = '/interface/pic_upload.php'

/** 网页端内部 ajax 端点：端点增删只维护这一张表 */
export const WEIBO_AJAX_PATHS = {
    /** 首页关注时间线（增量刷新） */
    unreadTimeline: '/ajax/feed/unreadfriendstimeline',
    /** 默认分组时间线 */
    timeline: '/ajax/feed/friendstimeline',
    /** 热门频道信息流 */
    hot: '/ajax/feed/hottimeline',
    /** 自建分组信息流 */
    group: '/ajax/feed/groupstimeline',
    /** 分组与热门频道表 */
    groups: '/ajax/feed/allGroups',
    /** 侧栏热搜榜 */
    hotRank: '/ajax/side/bandUnified',
    /** 热搜页「我的」榜 */
    mineBand: '/ajax/statuses/mineBand',
    /** 热搜页「热搜」榜 */
    hotSearch: '/ajax/side/hotSearch',
    /** 热搜页「文娱」榜 */
    entertainment: '/ajax/statuses/entertainment',
    /** 热搜页「社会」榜 */
    social: '/ajax/statuses/social',
    /** 热搜页「科技」榜 */
    technology: '/ajax/statuses/technology',
    /** 热搜页「生活」榜 */
    life: '/ajax/statuses/life',
    /** 热搜页「体育」榜 */
    sport: '/ajax/statuses/sport',
    /** 热搜页「ACG」榜 */
    acg: '/ajax/statuses/acg',
    /** 热搜页「同城」榜：额外带 citycode */
    city: '/ajax/statuses/city',
    /** 发表框表情配置 */
    emoticons: '/ajax/statuses/config',
    /** 发表框话题搜索：q 为空时上游回当前账号的常用话题 */
    topic: '/ajax/mblog/topic',
    /** 需登录态的图片下载端点：响应里的地址命中时改写成图床直链 */
    imageDownload: '/ajax/common/download',
    /** 当前登录账号信息 */
    profile: '/ajax/profile/info',
    /** 微博评论列表 */
    comments: '/ajax/statuses/buildComments',
    /** 转发列表：谁转发了这条微博，按页码分页 */
    repostTimeline: '/ajax/statuses/repostTimeline',
    /** 转发：formdata 提交微博 id 与转发附言（附言可空） */
    normalRepost: '/ajax/statuses/normal_repost',
    /** 删除微博（含转发）：formdata 只提交微博 id */
    destroyStatus: '/ajax/statuses/destroy',
    /** 发布评论：formdata 提交微博 id 与正文 */
    createComment: '/ajax/comments/create',
    /** 回复评论：与发布同参，额外带被回复评论 cid */
    replyComment: '/ajax/comments/reply',
    /** 删除评论：只提交评论 cid */
    destroyComment: '/ajax/statuses/destroyComment',
    /** 评论点赞：formdata 提交 object_id 与 object_type=comment，另带设备指纹 */
    likeComment: '/ajax/statuses/updateLike',
    /** 取消评论点赞：与点赞同参，不带指纹 */
    cancelLikeComment: '/ajax/statuses/destroyLike',
    /** 长文全文 */
    longText: '/ajax/statuses/longtext',
    /** 点赞 */
    setLike: '/ajax/statuses/setLike',
    /** 取消点赞 */
    cancelLike: '/ajax/statuses/cancelLike',
    /** 关注博主：formdata 提交 friend_uid 与卡片来源参数 */
    followAuthor: '/ajax/friendships/create',
    /** 取消关注博主：formdata 只提交 uid */
    unfollowAuthor: '/ajax/friendships/destory',
    /** 我的赞：按 uid 与页码读取点赞过的微博 */
    likelist: '/ajax/statuses/likelist',
    /** 关注分组：目标用户当前所在的分组 */
    userGroupOf: '/ajax/profile/getGroupList',
    /** 关注分组：账号下的全部分组 */
    userGroupList: '/ajax/profile/getGroups',
    /** 关注分组：新建（formdata 提交 name，公开时另有 isOpen） */
    userGroupCreate: '/ajax/profile/createGroup',
    /** 关注分组：把用户移入指定分组 */
    userGroupSet: '/ajax/profile/setGroup',
    /** 备注名：设置或清除 */
    userRemark: '/ajax/friendships/remarkUpdate',
    /** 他人主页的微博列表：按 uid 与页码读取该用户发布的微博 */
    userBlog: '/ajax/statuses/mymblog',
    /** 发布微博：formdata 提交正文与图片 pid */
    publish: '/ajax/statuses/update',
} as const

// ===== transport/httpClient.ts =====

/** 相邻两次请求的最小间隔：微博对高频访问会返回 418 或空列表，1.2s 与项目内其它外部接口口径一致 */
export const WEIBO_MIN_INTERVAL_MS = 1200

/** 单次请求超时：网页端首屏通常在 1s 内返回，留足慢网余量 */
export const WEIBO_DEFAULT_TIMEOUT_MS = 15_000

/** 失败重试次数：只对网络错误与 5xx 生效 */
export const WEIBO_MAX_RETRIES = 2

/** 桌面端 UA：与 Chrome 157 的浏览器上下文一致，避免被当作脚本客户端 */
export const WEIBO_WEB_USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36'


// ===== api/emoticons.ts =====

/** 中文表情表的位置：data.emoticon.ZH_CN.<分类>[{ phrase, url }] */
export const EMOTICON_LOCALE_KEY = 'ZH_CN'


// ===== api/longText.ts =====

/** 请求超时 */
export const LONG_TEXT_REQUEST_TIMEOUT_MS = 15_000


// ===== api/likes.ts =====

/** 上游每页固定 20 条：总数缺失或无法整除时用它估算是否还有下一页 */
export const LIKES_PAGE_SIZE = 20


// ===== api/hotRank.ts =====

/** 各榜单端点：标签差异只体现在地址上，参数按端点固定 */
export const HOT_RANK_TAB_PATHS: Readonly<Record<WeiboHotRankTab, string>> = {
    band: WEIBO_AJAX_PATHS.hotRank,
    mine: WEIBO_AJAX_PATHS.mineBand,
    hotSearch: WEIBO_AJAX_PATHS.hotSearch,
    entertainment: WEIBO_AJAX_PATHS.entertainment,
    social: WEIBO_AJAX_PATHS.social,
    technology: WEIBO_AJAX_PATHS.technology,
    life: WEIBO_AJAX_PATHS.life,
    sport: WEIBO_AJAX_PATHS.sport,
    acg: WEIBO_AJAX_PATHS.acg,
    city: WEIBO_AJAX_PATHS.city,
}

/** 颜色字面量：只放行 hex 与 rgb()/rgba()，避免任意字符串被当作样式值 */
export const HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/iu

export const RGB_COLOR_PATTERN = /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)$/iu

/** 推广标记关键字：上游给投放 / 活动话题打的 icon_desc，命中即不进榜（「商」= 商业投放，「上新」= 品牌活动位） */
export const PROMOTED_ICON_DESC_KEYWORDS: readonly string[] = ['商', '上新']


// ===== api/feed.ts =====

/** 各信息流端点：只做来源到地址总表的映射，新增来源补一行即可 */
export const FEED_PATHS: Readonly<Record<WeiboFeedSource, string>> = {
    timeline: WEIBO_AJAX_PATHS.timeline,
    hot: WEIBO_AJAX_PATHS.hot,
    group: WEIBO_AJAX_PATHS.group,
}

/** 热门频道的来源标记：上游据此区分发现页的新鲜流 */
export const HOT_EXTPARAM = 'discover|new_feed'

/** 时间线的刷新标志位：与网页端首屏一致 */
export const FEED_REFRESH = 4

/** 频道表完全不可用时的兜底 gid：推荐频道，gid 与 containerid 同值 */
export const HOT_FALLBACK_GID = '102803'

/** 默认分组中承载「最新微博」的条目名：时间线的 list_id 取自它 */
export const DEFAULT_TIMELINE_GROUP_TITLE = '最新微博'

/** 热门频道所在分区：「我的频道」是账号已勾选的，「频道推荐」是上游补充的，按此顺序合并 */
export const HOT_CHANNEL_SECTION_TITLES = ['我的频道', '频道推荐'] as const


// ===== api/write/publish.ts =====

/** 单张图片上传超时：几十 KB 到几 MB，30s 足够 */
export const WEIBO_UPLOAD_TIMEOUT_MS = 30_000

/** 发布请求超时：正文与 pid 都很小，超时即网络异常 */
export const WEIBO_PUBLISH_TIMEOUT_MS = 30_000

/** 指纹长度：网页端 fp 固定 33 位，首位是分区标记 0 */
export const FINGERPRINT_LENGTH = 33

/** 指纹字符集：与网页端一致的大小写字母 + 数字 */
export const FINGERPRINT_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'


// ===== api/write/interaction.ts =====

/** 写操作超时：比读接口更短，失败让用户立刻重试 */
export const INTERACTION_REQUEST_TIMEOUT_MS = 15_000

/**
 * 关注卡片的固定来源参数：这三个值来自网页端热门流的关注按钮。
 * 关键约束：上游还要求 followcardid 与 rid，两者都是每次渲染卡片时生成的动态 id，
 * 本项目的归一化数据没有该上下文，故不提交；friend_uid 是唯一必需的业务参数。
 */
export const WEIBO_FOLLOW_UICODE = '20000405'

export const WEIBO_FOLLOW_FID = '232184'

export const WEIBO_FOLLOW_PAGE = 'hotWeiboTab'


// ===== api/userBlog.ts =====

/** 上游每页固定 20 条：总数缺失或无法整除时用它估算是否还有下一页 */
export const USER_BLOG_PAGE_SIZE = 20

/** 主页列表的 feature 参数：与网页端「微博」标签一致 */
export const USER_BLOG_FEATURE = '0'


// ===== timeline/text.ts =====

/** 正文 HTML 上限：超过后不再做标签解析，直接退化成纯文本（普通微博正文远小于此值） */
export const MAX_POST_HTML_LENGTH = 12_000

/** 长文痕迹只可能在正文末尾：正则只看尾部这么多字符，顺带消除嵌套量词的回溯面 */
export const LONG_TEXT_TAIL_LENGTH = 200

/**
 * 长文摘要末尾的展开提示：可能是 `<a>展开</a>`、`<a>...展开</a>`、`<a>展开全文</a>`。
 * 卡片上另有展开按钮，正文里不需要再留一份，先在 HTML 层剥掉带链接的那一种。
 */
export const EXPAND_LINK_PATTERN = /<a\b[^>]*>\s*(?:\.{2,}|…+|。{2,})?\s*展开(?:全文)?\s*<\/a>/giu

/** 摘要末尾的纯文本展开提示：省略号 + 「展开」/「展开全文」，允许尾巴再跟标点 */
export const TRAILING_EXPAND_PATTERN = /(?:\s*(?:\.{2,}|…+|。{2,})\s*)+展开(?:全文)?[.。…]*\s*$/u

/** 摘要末尾的截断省略号：链接被剥掉后会单独剩下 `……`，需要一并清掉 */
export const TRAILING_ELLIPSIS_PATTERN = /(?:\s*(?:\.{2,}|…+|。{2,}))+\s*$/u

/** 长文痕迹：正文末尾的「展开 / 展开全文」，可能裹在标签里（`<a>展开全文</a>`、`<span class="expand">展开</span>`） */
export const LONG_TEXT_MARKER_PATTERN = /(?:展开全文|展开)(?:<[^>]*>)*\s*$/u

/**
 * 正文链接的主机白名单：微博主站与其子域承载 @账号、话题、超话页，
 * t.cn 是新浪自家短链服务（正文里的外链一律先经它跳转）。
 * 关键约束：不在名单内的地址不生成链接段，降级为纯文本——Webview 只负责展示，不承担导航。
 */
export const WEIBO_LINK_HOSTS = ['weibo.com', 'weibo.cn', 't.cn'] as const

/** 正文里的锚点与表情图：一次扫描保留两者在上游 HTML 里的原始先后 */
export const CONTENT_TAG_PATTERN = /<a\b[^>]*>[\s\S]*?<\/a>|<img\b[^>]*>/giu

/** `<a` 之后的合法字符：空白、`>` 才算开标签，排除 `<article>`、`<aside>` 等 */
export const ANCHOR_OPEN_FOLLOW_CHARS = new Set([0x20, 0x09, 0x0a, 0x0d, 0x3e])

/** 锚点内部拆出外层标签与内层内容：非贪婪匹配到最近的闭标签 */
export const ANCHOR_PARTS_PATTERN = /^<a\b[^>]*>([\s\S]*?)<\/a>$/iu

/** 是否为锚点开标签 */
export const ANCHOR_OPEN_PATTERN = /^<a\b/iu

/** usercard 属性里的账号 id：形如 `id=1234567890`，可与其它键值以 ; 分隔 */
export const USERCARD_ID_PATTERN = /(?:^|[;\s])id=(\d{1,25})(?:$|[;\s])/u

/** 锚点内部文本的 @账号形态：昵称整体在锚点内，允许含空格与符号 */
export const ANCHOR_MENTION_PATTERN = /^@(\S.{0,38})$/u


// ===== timeline/query.ts =====

/**
 * 渐进式整段 mp4 字段：`<video>` 能直接播放的只有这些，按清晰度优先取第一个可用地址。
 * 关键约束：`playback_list` 里是 DASH 分片（带 init / index range），不能直接播放，一律不取。
 */
export const PROGRESSIVE_VIDEO_KEYS = ['mp4_720p_mp4', 'mp4_hd_url', 'mp4_sd_url', 'stream_url_hd', 'stream_url'] as const


// ===== timeline/media.ts =====

/**
 * 图片主机白名单：新浪图床与表情 CDN 承载绝大多数图片；
 * 微博主站与移动站的图片端点也会直接出现在头像和正文里，一并放行。
 */
export const WEIBO_IMAGE_HOSTS = ['sinaimg.cn', 'sinajs.cn', 'weibo.com', 'weibo.cn'] as const

/** 视频主机白名单：整段 mp4 落在 f.video.weibocdn.com，部分旧资源在 video.weibo.com */
export const WEIBO_VIDEO_HOSTS = ['weibocdn.com', 'weibo.com', 'weibo.cn'] as const

/** 图床的尺寸目录：这些目录可换成 bmiddle；thumbnail 已足够小，不参与替换 */
export const IMAGE_SIZE_DIRS = new Set(['large', 'original', 'orj1080', 'orj960', 'mw2000', 'mw1024', 'mw690', 'thumb300'])


// ===== timeline/time.ts =====

/** 英文月份 → 0 起月份：微博 created_at 固定输出英文缩写 */
export const MONTH_INDEX: Readonly<Record<string, number>> = {
    Jan: 0,
    Feb: 1,
    Mar: 2,
    Apr: 3,
    May: 4,
    Jun: 5,
    Jul: 6,
    Aug: 7,
    Sep: 8,
    Oct: 9,
    Nov: 10,
    Dec: 11,
}


// ===== comments/read.ts =====

/** 单页默认条数：与网页端一致的 10 条 */
export const WEIBO_COMMENTS_DEFAULT_COUNT = 10

/** 单页上限：一次拉太多会明显拖慢展开评论的体感 */
export const MAX_COMMENT_COUNT = 30

/** 请求超时 */
export const COMMENTS_REQUEST_TIMEOUT_MS = 15_000

/** 子评论预览上限：上游一般只下发 2-3 条，多留无益且会把一级评论撑高 */
export const MAX_REPLY_PREVIEW = 3


// ===== comments/write.ts =====

/** 评论发布超时：写操作比读接口更短，失败让用户立刻重试 */
export const COMMENT_CREATE_TIMEOUT_MS = 15_000


// ===== groups/read.ts =====

/** 分组列表的固定查询参数：与网页端一致 */
export const USER_GROUP_FILTER = 'system'

export const USER_GROUP_HAS_RECOM = 'true'


// ===== groups/write.ts =====

/** 写操作超时：与其它写接口一致，失败让用户立刻重试 */
export const GROUPS_REQUEST_TIMEOUT_MS = 15_000

/** 默认分组 id：未归入任何自定义分组时上游用 0 表示 */
export const DEFAULT_GROUP_ID = '0'


// ===== reposts/read.ts =====

/** 单页默认条数：与网页端一致 */
export const WEIBO_REPOSTS_DEFAULT_COUNT = 10

/** 单页上限：转发列表一次拉太多没有意义 */
export const MAX_REPOST_COUNT = 50

/** 请求超时 */
export const REPOSTS_REQUEST_TIMEOUT_MS = 15_000


// ===== reposts/write.ts =====

/** 转发（写操作）超时：与评论写操作同口径，失败要尽快让用户重试 */
export const REPOST_MUTATE_TIMEOUT_MS = 15_000


// ===== app/note.ts =====

/** 采集方式说明：与 docs/modules/weibo.md 的剪藏模板一致 */
export const COLLECT_MODE = '微博浏览器 · 保存为笔记'

/** 未知作者的回退文案：上游隐藏昵称时仍要保证元信息可读 */
export const UNKNOWN_AUTHOR = '未知作者'

/** 正文为空时的兜底标题片段：纯图片微博没有可作标题的文本 */
export const FALLBACK_HEADING = '微博内容'

/** 正文摘要长度：H1 标题与文件名都取前 18 个字符 */
export const EXCERPT_LENGTH = 18


// ===== app/weiboDocumentService.ts =====

/** 新建文档的默认标题前缀 */
export const WEIBO_DOC_DEFAULT_TITLE = '未命名微博'

/** 连续重名时的最大顺延次数 */
export const WEIBO_DOC_MAX_CREATE_ATTEMPTS = 200


// ===== app/config.ts =====

/** 图片缓存子目录：与其它模块的缓存共处 globalStorage 根下 */
export const MEDIA_CACHE_DIR_NAME = 'weibo-media'


// ===== app/warmup.ts =====

/** 同一账号的预热间隔：开发时反复 Reload Window 不该每次都打三个接口 */
export const WARMUP_MIN_INTERVAL_MS = 15 * 60 * 1000


// ===== app/panel.ts =====

/**
 * 微博面板允许转交的上传方法：发表框只需要选图、上传字节与列表三类。
 * 关键约束：insert / remove / reveal 属编辑器语境，微博页面用不到；不开比开更安全，
 * 否则一个被注入的 Webview 脚本就能借面板删掉 uploads 下的任意文件。
 */
export const WEIBO_UPLOAD_METHODS: ReadonlySet<string> = new Set(['upload/pick', 'upload/bytes', 'upload/list'])

/**
 * 发表框图片浏览栏转交的只读方法：生图栏列举媒体库，在线图库栏列举已下载图片。
 * 关键约束：只放行这两个列举方法，媒体与图库的删除、插入、下载及密钥管理一律不向微博页面开放，
 * 否则被注入的 Webview 脚本可借面板写权限改动用户的媒体库与图库配置。
 */
export const WEIBO_MEDIA_METHODS: ReadonlySet<string> = new Set(['media/list'])

export const WEIBO_STOCK_METHODS: ReadonlySet<string> = new Set(['stock/downloaded'])

/** 错误文案上限：上游 msg 可能很长，回传前截断避免把整段响应带进提示 */
export const MAX_ERROR_MESSAGE_LENGTH = 200


// ===== media/intake.ts =====

/**
 * 图片传输方式：
 * - data-url：内联 base64（默认）。不依赖任何路径授权，是唯一验证过的稳定通道；
 * - webview-uri：宿主签发 asWebviewUri，浏览器按需取图（零 IPC 传输、不占双份内存）。
 *   依赖 localResourceRoots 且要求该目录在面板创建时已存在，否则签发地址会被拒（表现为全部图片不显示）。
 * 关键约束：切换后需重开面板；两条通道都只回传本地缓存文件，不暴露远程地址。
 */
export const IMAGE_TRANSPORT: 'webview-uri' | 'data-url' = 'data-url'


// ===== media/imageProxy.ts =====

/** 同时下载数：一页几十张图同时发起会把本地连接表与图床限流一起打满 */
export const MAX_CONCURRENT_DOWNLOADS = 4

/** 缓存文件上限与清理目标：超出后按修改时间删旧，避免缓存无限增长 */
export const MAX_CACHE_FILES = 800

export const PRUNE_TARGET_FILES = 600

/** 触发清理的写入间隔：不必每次写入都扫目录 */
export const PRUNE_INTERVAL_WRITES = 40

/** 清理时每批 stat 的文件数：全目录一次性 stat 会在 Windows 上撞 FD 上限 */
export const PRUNE_STAT_BATCH = 40

/** 命中查找的扩展名顺序：与下载时可能产生的后缀一致 */
export const CACHE_EXTENSIONS = ['jpg', 'png', 'gif', 'webp', 'bmp'] as const

/** 官方原图下载端点允许跟随的最大跳数：正常只有一跳，防上游循环重定向 */
export const IMAGE_MAX_REDIRECTS = 3


// ===== media/imageData.ts =====

/** 允许缓存的内容类型与扩展名：只收静态位图，SVG 等可携带脚本的类型一律拒绝 */
export const MIME_EXTENSIONS: Readonly<Record<string, string>> = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/pjpeg': 'jpg',
    'image/png': 'png',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/bmp': 'bmp',
    'image/x-ms-bmp': 'bmp',
}

/**
 * 回传 Webview 的单张上限（原始字节）：base64 会再膨胀约三分之一，
 * 上限压到 1.5MB 后单条字符串约 2MB；更大的图由面板改取 bmiddle 缩略图。
 */
export const INLINE_MAX_BYTES = 1.5 * 1024 * 1024

/** 内联缓存条目上限：同一张图反复挂载时省掉读盘与 base64 编码 */
export const INLINE_CACHE_ENTRIES = 12

/** 内联缓存总字符上限：约等于 12 张上限图的字符串体积，超出按插入序淘汰 */
export const INLINE_CACHE_CHARS = 24 * 1024 * 1024

/** 扩展名 → MIME：缓存文件按魔数或内容类型落盘，这里只做回填 */
export const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
    jpg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
    bmp: 'image/bmp',
}


// ===== media/imageNetwork.ts =====

/** 单张上限：超长竖图可能很大，超过该体积改取 bmiddle 缩略图 */
export const MAX_IMAGE_BYTES = 24 * 1024 * 1024

/** 连接超时：undici 默认要 10s 才报错，这里收到 6s，快速暴露不可达并进入下一级 */
export const IMAGE_CONNECT_TIMEOUT_MS = 6000

/** 读取超时：图片比接口响应慢，但仍要防止连接挂死 */
export const DOWNLOAD_TIMEOUT_MS = 20_000

/** 直连失败后的重试间隔：瞬时丢包在移动网络与代理切换时很常见 */
export const DIRECT_RETRY_DELAY_MS = 300

/** 与浏览器抓包一致的请求头：图床与 CDN 会按来源与抓取上下文判断 */
export const BASE_HEADERS: Readonly<Record<string, string>> = {
    Referer: WEIBO_WEB_REFERER,
    'User-Agent': WEIBO_WEB_USER_AGENT,
    Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    'Sec-Fetch-Dest': 'image',
    'Sec-Fetch-Mode': 'no-cors',
    'Sec-Fetch-Site': 'cross-site',
    Priority: 'u=1, i',
}

/** 会话凭证适用域：微博登录态只对主站及其子域有效，跨站发送等于把 Cookie 交给第三方域 */
export const WEIBO_SESSION_HOSTS = ['weibo.com'] as const


// ===== media/videoServer.ts =====

/** 视频中转路径：只有这一个入口，其余路径一律 404 */
export const VIDEO_ROUTE = '/video'

/** 访问令牌的查询参数名：拼在本地播放地址里，Webview 无需额外逻辑 */
export const TOKEN_PARAM = 't'

/** 访问令牌字节数：128 位随机串，本机进程无法猜出 */
export const TOKEN_BYTES = 16

/** 只绑回环地址：中转服务不对外暴露，端口由系统分配 */
export const LOOPBACK_HOST = '127.0.0.1'

/**
 * 上游首字节超时：定时器在拿到响应头后立即清除，信号只覆盖建连与首字节，
 * 长视频的持续传输不受影响（AbortSignal 若作用于整个响应，超过 5 分钟的视频会被掐断）。
 */
export const VIDEO_CONNECT_TIMEOUT_MS = 60_000

/** 允许跟随的重定向跳数：正常只有一跳，超限直接放弃 */
export const VIDEO_MAX_REDIRECTS = 3

/** 明确的非媒体类型：命中即拒绝，避免把上游错误页当作中转内容回吐给播放器 */
export const NON_MEDIA_TYPES = ['text/html', 'application/json'] as const


// ===== media/videoTranscode.ts =====

/** 同时转码数：每个 ffmpeg 都是独立进程，超出后回退原样转发 */
export const MAX_TRANSCODES = 2


// ===== media/avatar.ts =====

/** 头像文件名：固定名，便于「有则用它、无则重下」的判定 */
export const WEIBO_AVATAR_FILE = 'weibo_avatar.jpg'

/** 内联上限：头像通常几十 KB，超过基本说明取到了别的对象（例如封面大图） */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024


// ===== protocol/writeGate.ts =====

/** 写操作方法集合：登记即受互斥保护 */
export const WEIBO_WRITE_METHODS: ReadonlySet<string> = new Set([
    WEIBO_METHODS.publish,
    WEIBO_METHODS.commentCreate,
    WEIBO_METHODS.commentDestroy,
    WEIBO_METHODS.commentLike,
    WEIBO_METHODS.repost,
    WEIBO_METHODS.repostLike,
    WEIBO_METHODS.destroyStatus,
    WEIBO_METHODS.like,
    WEIBO_METHODS.authorFollow,
    WEIBO_METHODS.userGroupCreate,
    WEIBO_METHODS.userGroupSave,
    WEIBO_METHODS.userRemark,
    WEIBO_METHODS.citySave,
    WEIBO_METHODS.blockListSave,
    WEIBO_METHODS.credentialSave,
    WEIBO_METHODS.credentialClear,
])


// ===== store/metadataCache.ts =====

/** 缓存文件名：位于 weibo/.cache/ 下，随文档目录一起备份 */
export const WEIBO_CACHE_FILE = 'weibo.json'

/** 缓存文件结构版本：结构变更时递增，旧版本按空缓存处理，下次访问自然重建 */
export const CACHE_VERSION = 1

/**
 * 各来源的有效期：分组 / 热搜 / 表情不过期——三者都有主动刷新入口（写后失效、刷新按钮、
 * 表情几乎不变），过期回源只会白白增加请求；账号信息没有手动刷新入口，给 7 天，
 * 避免昵称、认证与头像长期停留在旧值。
 */
export const CACHE_TTL_MS: Readonly<Record<WeiboCacheKey, number>> = {
    groups: Number.POSITIVE_INFINITY,
    hotRank: Number.POSITIVE_INFINITY,
    emoticons: Number.POSITIVE_INFINITY,
    profile: 7 * 24 * 60 * 60 * 1000,
}


// ===== store/credential.ts =====

/** SecretStorage 中的 Cookie 键：与公众号密钥的 `zhai.wechat.` 前缀区分 */
export const COOKIE_SECRET_KEY = 'zhai.weibo.webCookie'

/** 保存时刻键：仅用于前端展示与排障，不参与鉴权 */
export const COOKIE_SAVED_AT_KEY = 'zhai.weibo.webCookieSavedAt'

/** Cookie 串长度上限：正常登录态远小于此值，超出基本可判定为误粘贴了整段请求头或脚本 */
export const MAX_COOKIE_LENGTH = 8192

/** 可见 ASCII 白名单：Cookie 只允许可打印字符，出现换行/控制字符一律拒绝 */
export const VISIBLE_ASCII_PATTERN = /^[\x20-\x7E]+$/u

/** 登录态关键 Cookie：网页版 ajax 接口靠它识别会话，缺失必然 401 */
export const REQUIRED_COOKIE_NAME = 'SUB'
