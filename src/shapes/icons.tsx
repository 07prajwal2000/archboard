/** Curated system-design icon registry: individually imported lucide + simple-icons + doc.files. */
import type { ComponentType, SVGProps } from 'react'
import { useStore } from '../core/store'
import L_Activity from 'lucide-react/icons/activity'
import L_AlertTriangle from 'lucide-react/icons/alert-triangle'
import L_AppWindow from 'lucide-react/icons/app-window'
import L_Archive from 'lucide-react/icons/archive'
import L_ArrowLeftRight from 'lucide-react/icons/arrow-left-right'
import L_AudioLines from 'lucide-react/icons/audio-lines'
import L_BadgeCheck from 'lucide-react/icons/badge-check'
import L_BarChart3 from 'lucide-react/icons/bar-chart-3'
import L_Bell from 'lucide-react/icons/bell'
import L_Binary from 'lucide-react/icons/binary'
import L_Blocks from 'lucide-react/icons/blocks'
import L_BookOpen from 'lucide-react/icons/book-open'
import L_Bot from 'lucide-react/icons/bot'
import L_BotMessageSquare from 'lucide-react/icons/bot-message-square'
import L_Box from 'lucide-react/icons/box'
import L_Boxes from 'lucide-react/icons/boxes'
import L_Braces from 'lucide-react/icons/braces'
import L_Brain from 'lucide-react/icons/brain'
import L_BrainCircuit from 'lucide-react/icons/brain-circuit'
import L_Bug from 'lucide-react/icons/bug'
import L_Building2 from 'lucide-react/icons/building-2'
import L_Cable from 'lucide-react/icons/cable'
import L_Calendar from 'lucide-react/icons/calendar'
import L_CheckCircle2 from 'lucide-react/icons/check-circle-2'
import L_CheckSquare from 'lucide-react/icons/check-square'
import L_CircleDot from 'lucide-react/icons/circle-dot'
import L_ClipboardCheck from 'lucide-react/icons/clipboard-check'
import L_Clock from 'lucide-react/icons/clock'
import L_Cloud from 'lucide-react/icons/cloud'
import L_CloudCog from 'lucide-react/icons/cloud-cog'
import L_Code2 from 'lucide-react/icons/code-2'
import L_Cog from 'lucide-react/icons/cog'
import L_Coins from 'lucide-react/icons/coins'
import L_Columns3 from 'lucide-react/icons/columns-3'
import L_Combine from 'lucide-react/icons/combine'
import L_Compass from 'lucide-react/icons/compass'
import L_Container from 'lucide-react/icons/container'
import L_Cpu from 'lucide-react/icons/cpu'
import L_CreditCard from 'lucide-react/icons/credit-card'
import L_Database from 'lucide-react/icons/database'
import L_DatabaseBackup from 'lucide-react/icons/database-backup'
import L_DatabaseSearch from 'lucide-react/icons/database-search'
import L_DatabaseZap from 'lucide-react/icons/database-zap'
import L_Download from 'lucide-react/icons/download'
import L_ExternalLink from 'lucide-react/icons/external-link'
import L_Eye from 'lucide-react/icons/eye'
import L_FileCheck from 'lucide-react/icons/file-check'
import L_FileCode from 'lucide-react/icons/file-code'
import L_FileInput from 'lucide-react/icons/file-input'
import L_FileJson from 'lucide-react/icons/file-json'
import L_FileOutput from 'lucide-react/icons/file-output'
import L_FileSearch from 'lucide-react/icons/file-search'
import L_FileStack from 'lucide-react/icons/file-stack'
import L_FileText from 'lucide-react/icons/file-text'
import L_FileWarning from 'lucide-react/icons/file-warning'
import L_Files from 'lucide-react/icons/files'
import L_Filter from 'lucide-react/icons/filter'
import L_FingerprintPattern from 'lucide-react/icons/fingerprint-pattern'
import L_Flag from 'lucide-react/icons/flag'
import L_FlaskConical from 'lucide-react/icons/flask-conical'
import L_Folder from 'lucide-react/icons/folder'
import L_FolderTree from 'lucide-react/icons/folder-tree'
import L_Gauge from 'lucide-react/icons/gauge'
import L_GitBranch from 'lucide-react/icons/git-branch'
import L_GitCompare from 'lucide-react/icons/git-compare'
import L_GitFork from 'lucide-react/icons/git-fork'
import L_GitMerge from 'lucide-react/icons/git-merge'
import L_GitPullRequest from 'lucide-react/icons/git-pull-request'
import L_Globe from 'lucide-react/icons/globe'
import L_Hammer from 'lucide-react/icons/hammer'
import L_Hand from 'lucide-react/icons/hand'
import L_Handshake from 'lucide-react/icons/handshake'
import L_HardDrive from 'lucide-react/icons/hard-drive'
import L_Hash from 'lucide-react/icons/hash'
import L_History from 'lucide-react/icons/history'
import L_Image from 'lucide-react/icons/image'
import L_Inbox from 'lucide-react/icons/inbox'
import L_Info from 'lucide-react/icons/info'
import L_Key from 'lucide-react/icons/key'
import L_KeyRound from 'lucide-react/icons/key-round'
import L_Laptop from 'lucide-react/icons/laptop'
import L_Layers from 'lucide-react/icons/layers'
import L_LayoutDashboard from 'lucide-react/icons/layout-dashboard'
import L_LayoutGrid from 'lucide-react/icons/layout-grid'
import L_Library from 'lucide-react/icons/library'
import L_Lightbulb from 'lucide-react/icons/lightbulb'
import L_LineChart from 'lucide-react/icons/line-chart'
import L_Link2 from 'lucide-react/icons/link-2'
import L_List from 'lucide-react/icons/list'
import L_ListChecks from 'lucide-react/icons/list-checks'
import L_ListOrdered from 'lucide-react/icons/list-ordered'
import L_ListTree from 'lucide-react/icons/list-tree'
import L_Lock from 'lucide-react/icons/lock'
import L_LockOpen from 'lucide-react/icons/lock-open'
import L_Mail from 'lucide-react/icons/mail'
import L_MapPin from 'lucide-react/icons/map-pin'
import L_Megaphone from 'lucide-react/icons/megaphone'
import L_Merge from 'lucide-react/icons/merge'
import L_MessageSquare from 'lucide-react/icons/message-square'
import L_MessageSquareCode from 'lucide-react/icons/message-square-code'
import L_MessageSquareQuote from 'lucide-react/icons/message-square-quote'
import L_MessageSquareText from 'lucide-react/icons/message-square-text'
import L_Mic from 'lucide-react/icons/mic'
import L_Microscope from 'lucide-react/icons/microscope'
import L_Monitor from 'lucide-react/icons/monitor'
import L_MousePointerClick from 'lucide-react/icons/mouse-pointer-click'
import L_Network from 'lucide-react/icons/network'
import L_SquareDashed from 'lucide-react/icons/square-dashed'
import L_EthernetPort from 'lucide-react/icons/ethernet-port'
import L_GlobeLock from 'lucide-react/icons/globe-lock'
import L_BrickWallShield from 'lucide-react/icons/brick-wall-shield'
import L_ListFilter from 'lucide-react/icons/list-filter'
import L_Milestone from 'lucide-react/icons/milestone'
import L_LogOut from 'lucide-react/icons/log-out'
import L_DoorOpen from 'lucide-react/icons/door-open'
import L_ArrowRightFromLine from 'lucide-react/icons/arrow-right-from-line'
import L_ArrowUpFromLine from 'lucide-react/icons/arrow-up-from-line'
import L_NotebookText from 'lucide-react/icons/notebook-text'
import L_Package from 'lucide-react/icons/package'
import L_PanelLeft from 'lucide-react/icons/panel-left'
import L_PieChart from 'lucide-react/icons/pie-chart'
import L_Play from 'lucide-react/icons/play'
import L_Plug from 'lucide-react/icons/plug'
import L_Puzzle from 'lucide-react/icons/puzzle'
import L_Quote from 'lucide-react/icons/quote'
import L_Radar from 'lucide-react/icons/radar'
import L_Radio from 'lucide-react/icons/radio'
import L_Receipt from 'lucide-react/icons/receipt'
import L_RefreshCw from 'lucide-react/icons/refresh-cw'
import L_Repeat from 'lucide-react/icons/repeat'
import L_RotateCcw from 'lucide-react/icons/rotate-ccw'
import L_Route from 'lucide-react/icons/route'
import L_Router from 'lucide-react/icons/router'
import L_Rows3 from 'lucide-react/icons/rows-3'
import L_Rss from 'lucide-react/icons/rss'
import L_Scale from 'lucide-react/icons/scale'
import L_ScanEye from 'lucide-react/icons/scan-eye'
import L_ScanSearch from 'lucide-react/icons/scan-search'
import L_ScanText from 'lucide-react/icons/scan-text'
import L_Scissors from 'lucide-react/icons/scissors'
import L_ScrollText from 'lucide-react/icons/scroll-text'
import L_Search from 'lucide-react/icons/search'
import L_Send from 'lucide-react/icons/send'
import L_Server from 'lucide-react/icons/server'
import L_ServerCog from 'lucide-react/icons/server-cog'
import L_Settings from 'lucide-react/icons/settings'
import L_Share2 from 'lucide-react/icons/share-2'
import L_Shield from 'lucide-react/icons/shield'
import L_ShieldAlert from 'lucide-react/icons/shield-alert'
import L_ShieldBan from 'lucide-react/icons/shield-ban'
import L_ShieldCheck from 'lucide-react/icons/shield-check'
import L_ShieldUser from 'lucide-react/icons/shield-user'
import L_ShoppingCart from 'lucide-react/icons/shopping-cart'
import L_Signpost from 'lucide-react/icons/signpost'
import L_SlidersHorizontal from 'lucide-react/icons/sliders-horizontal'
import L_Smartphone from 'lucide-react/icons/smartphone'
import L_Sparkles from 'lucide-react/icons/sparkles'
import L_Split from 'lucide-react/icons/split'
import L_SquareTerminal from 'lucide-react/icons/square-terminal'
import L_Store from 'lucide-react/icons/store'
import L_StickyNote from 'lucide-react/icons/sticky-note'
import L_Table from 'lucide-react/icons/table'
import L_TableProperties from 'lucide-react/icons/table-properties'
import L_Tablet from 'lucide-react/icons/tablet'
import L_Tag from 'lucide-react/icons/tag'
import L_Target from 'lucide-react/icons/target'
import L_Terminal from 'lucide-react/icons/terminal'
import L_TextSearch from 'lucide-react/icons/text-search'
import L_Ticket from 'lucide-react/icons/ticket'
import L_Timer from 'lucide-react/icons/timer'
import L_ToggleRight from 'lucide-react/icons/toggle-right'
import L_TrendingUp from 'lucide-react/icons/trending-up'
import L_Unplug from 'lucide-react/icons/unplug'
import L_Upload from 'lucide-react/icons/upload'
import L_User from 'lucide-react/icons/user'
import L_UserCheck from 'lucide-react/icons/user-check'
import L_UserCog from 'lucide-react/icons/user-cog'
import L_Users from 'lucide-react/icons/users'
import L_Video from 'lucide-react/icons/video'
import L_Volume2 from 'lucide-react/icons/volume-2'
import L_Wallet from 'lucide-react/icons/wallet'
import L_WandSparkles from 'lucide-react/icons/wand-sparkles'
import L_Waypoints from 'lucide-react/icons/waypoints'
import L_Webhook from 'lucide-react/icons/webhook'
import L_Wifi from 'lucide-react/icons/wifi'
import L_Workflow from 'lucide-react/icons/workflow'
import L_Wrench from 'lucide-react/icons/wrench'
import L_XCircle from 'lucide-react/icons/x-circle'
import L_Zap from 'lucide-react/icons/zap'
import {
  siAlgolia,
  siAngular,
  siAnsible,
  siAnthropic,
  siApache,
  siApacheairflow,
  siApachecassandra,
  siApacheflink,
  siApachekafka,
  siApachepulsar,
  siApachespark,
  siApollographql,
  siAppwrite,
  siArgo,
  siAstro,
  siAuth0,
  siBackblaze,
  siBitbucket,
  siBun,
  siCaddy,
  siCelery,
  siCircleci,
  siClaude,
  siClerk,
  siClickhouse,
  siCloudflare,
  siCloudinary,
  siCockroachlabs,
  siConfluence,
  siConsul,
  siConvex,
  siDatabricks,
  siDatadog,
  siDeepseek,
  siDeno,
  siDigitalocean,
  siDiscord,
  siDjango,
  siDocker,
  siDotnet,
  siDrizzle,
  siDuckdb,
  siElastic,
  siElasticsearch,
  siElixir,
  siEnvoyproxy,
  siExpress,
  siFastapi,
  siFastly,
  siFigma,
  siFirebase,
  siFlask,
  siFluentd,
  siFlydotio,
  siGithub,
  siGithubactions,
  siGitlab,
  siGo,
  siGooglebigquery,
  siGooglecloud,
  siGooglegemini,
  siGrafana,
  siGraphql,
  siHaproxy,
  siHashicorp,
  siHasura,
  siHelm,
  siHetzner,
  siHuggingface,
  siInfluxdb,
  siIstio,
  siJaeger,
  siJavascript,
  siJenkins,
  siJira,
  siJupyter,
  siKeycloak,
  siKibana,
  siKong,
  siKotlin,
  siKubernetes,
  siLangchain,
  siLanggraph,
  siLaravel,
  siLinear,
  siLinkerd,
  siLinux,
  siLivekit,
  siLogstash,
  siMariadb,
  siMeilisearch,
  siMeta,
  siMilvus,
  siMinio,
  siMistralai,
  siMlflow,
  siModelcontextprotocol,
  siMongodb,
  siMysql,
  siNatsdotio,
  siNeo4j,
  siNeon,
  siNestjs,
  siNetlify,
  siNewrelic,
  siNextdotjs,
  siNginx,
  siNodedotjs,
  siNotion,
  siNuxt,
  siOkta,
  siOllama,
  siOpenapiinitiative,
  siOpenjdk,
  siOpenrouter,
  siOpensearch,
  siOpentelemetry,
  siPagerduty,
  siPaypal,
  siPerplexity,
  siPlanetscale,
  siPocketbase,
  siPodman,
  siPostgresql,
  siPostman,
  siPrisma,
  siPrometheus,
  siPydantic,
  siPython,
  siPytorch,
  siQdrant,
  siRabbitmq,
  siRailway,
  siRay,
  siReact,
  siRedis,
  siRemix,
  siRender,
  siReplicate,
  siResend,
  siRubyonrails,
  siRust,
  siScikitlearn,
  siSentry,
  siShopify,
  siSnowflake,
  siSocketdotio,
  siSplunk,
  siSpring,
  siSqlite,
  siStripe,
  siSupabase,
  siSvelte,
  siSwagger,
  siTailwindcss,
  siTemporal,
  siTensorflow,
  siTerraform,
  siTimescale,
  siTraefikproxy,
  siTrpc,
  siTurso,
  siTypescript,
  siUbuntu,
  siUpstash,
  siVault,
  siVercel,
  siVite,
  siVllm,
  siVuedotjs,
  siWebrtc,
  siWeightsandbiases,
} from 'simple-icons'
import type { SimpleIcon } from 'simple-icons'

type LucideIcon = ComponentType<SVGProps<SVGSVGElement> & { size?: number | string; strokeWidth?: number }>

const lucideIcons: Record<string, { label: string; Component: LucideIcon }> = {
  'activity': { label: 'Activity', Component: L_Activity },
  'alert-triangle': { label: 'Alert Triangle', Component: L_AlertTriangle },
  'app-window': { label: 'App Window', Component: L_AppWindow },
  'archive': { label: 'Archive', Component: L_Archive },
  'arrow-left-right': { label: 'Arrow Left Right', Component: L_ArrowLeftRight },
  'audio-lines': { label: 'Audio Lines', Component: L_AudioLines },
  'badge-check': { label: 'Badge Check', Component: L_BadgeCheck },
  'bar-chart-3': { label: 'Bar Chart 3', Component: L_BarChart3 },
  'bell': { label: 'Bell', Component: L_Bell },
  'binary': { label: 'Binary', Component: L_Binary },
  'blocks': { label: 'Blocks', Component: L_Blocks },
  'book-open': { label: 'Book Open', Component: L_BookOpen },
  'bot': { label: 'Bot', Component: L_Bot },
  'bot-message-square': { label: 'Bot Message Square', Component: L_BotMessageSquare },
  'box': { label: 'Box', Component: L_Box },
  'boxes': { label: 'Boxes', Component: L_Boxes },
  'braces': { label: 'Braces', Component: L_Braces },
  'brain': { label: 'Brain', Component: L_Brain },
  'brain-circuit': { label: 'Brain Circuit', Component: L_BrainCircuit },
  'bug': { label: 'Bug', Component: L_Bug },
  'building-2': { label: 'Building 2', Component: L_Building2 },
  'cable': { label: 'Cable', Component: L_Cable },
  'calendar': { label: 'Calendar', Component: L_Calendar },
  'check-circle-2': { label: 'Check Circle 2', Component: L_CheckCircle2 },
  'check-square': { label: 'Check Square', Component: L_CheckSquare },
  'circle-dot': { label: 'Circle Dot', Component: L_CircleDot },
  'clipboard-check': { label: 'Clipboard Check', Component: L_ClipboardCheck },
  'clock': { label: 'Clock', Component: L_Clock },
  'cloud': { label: 'Cloud', Component: L_Cloud },
  'cloud-cog': { label: 'Cloud Cog', Component: L_CloudCog },
  'code-2': { label: 'Code 2', Component: L_Code2 },
  'cog': { label: 'Cog', Component: L_Cog },
  'coins': { label: 'Coins', Component: L_Coins },
  'columns-3': { label: 'Columns 3', Component: L_Columns3 },
  'combine': { label: 'Combine', Component: L_Combine },
  'compass': { label: 'Compass', Component: L_Compass },
  'container': { label: 'Container', Component: L_Container },
  'cpu': { label: 'Cpu', Component: L_Cpu },
  'credit-card': { label: 'Credit Card', Component: L_CreditCard },
  'database': { label: 'Database', Component: L_Database },
  'database-backup': { label: 'Database Backup', Component: L_DatabaseBackup },
  'database-search': { label: 'Database Search', Component: L_DatabaseSearch },
  'database-zap': { label: 'Database Zap', Component: L_DatabaseZap },
  'download': { label: 'Download', Component: L_Download },
  'external-link': { label: 'External Link', Component: L_ExternalLink },
  'eye': { label: 'Eye', Component: L_Eye },
  'file-check': { label: 'File Check', Component: L_FileCheck },
  'file-code': { label: 'File Code', Component: L_FileCode },
  'file-input': { label: 'File Input', Component: L_FileInput },
  'file-json': { label: 'File Json', Component: L_FileJson },
  'file-output': { label: 'File Output', Component: L_FileOutput },
  'file-search': { label: 'File Search', Component: L_FileSearch },
  'file-stack': { label: 'File Stack', Component: L_FileStack },
  'file-text': { label: 'File Text', Component: L_FileText },
  'file-warning': { label: 'File Warning', Component: L_FileWarning },
  'files': { label: 'Files', Component: L_Files },
  'filter': { label: 'Filter', Component: L_Filter },
  'fingerprint-pattern': { label: 'Fingerprint Pattern', Component: L_FingerprintPattern },
  'flag': { label: 'Flag', Component: L_Flag },
  'flask-conical': { label: 'Flask Conical', Component: L_FlaskConical },
  'folder': { label: 'Folder', Component: L_Folder },
  'folder-tree': { label: 'Folder Tree', Component: L_FolderTree },
  'gauge': { label: 'Gauge', Component: L_Gauge },
  'git-branch': { label: 'Git Branch', Component: L_GitBranch },
  'git-compare': { label: 'Git Compare', Component: L_GitCompare },
  'git-fork': { label: 'Git Fork', Component: L_GitFork },
  'git-merge': { label: 'Git Merge', Component: L_GitMerge },
  'git-pull-request': { label: 'Git Pull Request', Component: L_GitPullRequest },
  'globe': { label: 'Globe', Component: L_Globe },
  'hammer': { label: 'Hammer', Component: L_Hammer },
  'hand': { label: 'Hand', Component: L_Hand },
  'handshake': { label: 'Handshake', Component: L_Handshake },
  'hard-drive': { label: 'Hard Drive', Component: L_HardDrive },
  'hash': { label: 'Hash', Component: L_Hash },
  'history': { label: 'History', Component: L_History },
  'image': { label: 'Image', Component: L_Image },
  'inbox': { label: 'Inbox', Component: L_Inbox },
  'info': { label: 'Info', Component: L_Info },
  'key': { label: 'Key', Component: L_Key },
  'key-round': { label: 'Key Round', Component: L_KeyRound },
  'laptop': { label: 'Laptop', Component: L_Laptop },
  'layers': { label: 'Layers', Component: L_Layers },
  'layout-dashboard': { label: 'Layout Dashboard', Component: L_LayoutDashboard },
  'layout-grid': { label: 'Layout Grid', Component: L_LayoutGrid },
  'library': { label: 'Library', Component: L_Library },
  'lightbulb': { label: 'Lightbulb', Component: L_Lightbulb },
  'line-chart': { label: 'Line Chart', Component: L_LineChart },
  'link-2': { label: 'Link 2', Component: L_Link2 },
  'list': { label: 'List', Component: L_List },
  'list-checks': { label: 'List Checks', Component: L_ListChecks },
  'list-ordered': { label: 'List Ordered', Component: L_ListOrdered },
  'list-tree': { label: 'List Tree', Component: L_ListTree },
  'lock': { label: 'Lock', Component: L_Lock },
  'lock-open': { label: 'Lock Open', Component: L_LockOpen },
  'mail': { label: 'Mail', Component: L_Mail },
  'map-pin': { label: 'Map Pin', Component: L_MapPin },
  'megaphone': { label: 'Megaphone', Component: L_Megaphone },
  'merge': { label: 'Merge', Component: L_Merge },
  'sticky-note': { label: 'Sticky Note', Component: L_StickyNote },
  'message-square': { label: 'Message Square', Component: L_MessageSquare },
  'message-square-code': { label: 'Message Square Code', Component: L_MessageSquareCode },
  'message-square-quote': { label: 'Message Square Quote', Component: L_MessageSquareQuote },
  'message-square-text': { label: 'Message Square Text', Component: L_MessageSquareText },
  'mic': { label: 'Mic', Component: L_Mic },
  'microscope': { label: 'Microscope', Component: L_Microscope },
  'monitor': { label: 'Monitor', Component: L_Monitor },
  'mouse-pointer-click': { label: 'Mouse Pointer Click', Component: L_MousePointerClick },
  'network': { label: 'Network', Component: L_Network },
  'square-dashed': { label: 'Square Dashed', Component: L_SquareDashed },
  'ethernet-port': { label: 'Ethernet Port', Component: L_EthernetPort },
  'globe-lock': { label: 'Globe Lock', Component: L_GlobeLock },
  'brick-wall-shield': { label: 'Brick Wall Shield', Component: L_BrickWallShield },
  'list-filter': { label: 'List Filter', Component: L_ListFilter },
  'milestone': { label: 'Milestone', Component: L_Milestone },
  'log-out': { label: 'Log Out', Component: L_LogOut },
  'door-open': { label: 'Door Open', Component: L_DoorOpen },
  'arrow-right-from-line': { label: 'Arrow Right From Line', Component: L_ArrowRightFromLine },
  'arrow-up-from-line': { label: 'Arrow Up From Line', Component: L_ArrowUpFromLine },
  'notebook-text': { label: 'Notebook Text', Component: L_NotebookText },
  'package': { label: 'Package', Component: L_Package },
  'panel-left': { label: 'Panel Left', Component: L_PanelLeft },
  'pie-chart': { label: 'Pie Chart', Component: L_PieChart },
  'play': { label: 'Play', Component: L_Play },
  'plug': { label: 'Plug', Component: L_Plug },
  'puzzle': { label: 'Puzzle', Component: L_Puzzle },
  'quote': { label: 'Quote', Component: L_Quote },
  'radar': { label: 'Radar', Component: L_Radar },
  'radio': { label: 'Radio', Component: L_Radio },
  'receipt': { label: 'Receipt', Component: L_Receipt },
  'refresh-cw': { label: 'Refresh Cw', Component: L_RefreshCw },
  'repeat': { label: 'Repeat', Component: L_Repeat },
  'rotate-ccw': { label: 'Rotate Ccw', Component: L_RotateCcw },
  'route': { label: 'Route', Component: L_Route },
  'router': { label: 'Router', Component: L_Router },
  'rows-3': { label: 'Rows 3', Component: L_Rows3 },
  'rss': { label: 'Rss', Component: L_Rss },
  'scale': { label: 'Scale', Component: L_Scale },
  'scan-eye': { label: 'Scan Eye', Component: L_ScanEye },
  'scan-search': { label: 'Scan Search', Component: L_ScanSearch },
  'scan-text': { label: 'Scan Text', Component: L_ScanText },
  'scissors': { label: 'Scissors', Component: L_Scissors },
  'scroll-text': { label: 'Scroll Text', Component: L_ScrollText },
  'search': { label: 'Search', Component: L_Search },
  'send': { label: 'Send', Component: L_Send },
  'server': { label: 'Server', Component: L_Server },
  'server-cog': { label: 'Server Cog', Component: L_ServerCog },
  'settings': { label: 'Settings', Component: L_Settings },
  'share-2': { label: 'Share 2', Component: L_Share2 },
  'shield': { label: 'Shield', Component: L_Shield },
  'shield-alert': { label: 'Shield Alert', Component: L_ShieldAlert },
  'shield-ban': { label: 'Shield Ban', Component: L_ShieldBan },
  'shield-check': { label: 'Shield Check', Component: L_ShieldCheck },
  'shield-user': { label: 'Shield User', Component: L_ShieldUser },
  'shopping-cart': { label: 'Shopping Cart', Component: L_ShoppingCart },
  'signpost': { label: 'Signpost', Component: L_Signpost },
  'sliders-horizontal': { label: 'Sliders Horizontal', Component: L_SlidersHorizontal },
  'smartphone': { label: 'Smartphone', Component: L_Smartphone },
  'sparkles': { label: 'Sparkles', Component: L_Sparkles },
  'split': { label: 'Split', Component: L_Split },
  'square-terminal': { label: 'Square Terminal', Component: L_SquareTerminal },
  'store': { label: 'Store', Component: L_Store },
  'table': { label: 'Table', Component: L_Table },
  'table-properties': { label: 'Table Properties', Component: L_TableProperties },
  'tablet': { label: 'Tablet', Component: L_Tablet },
  'tag': { label: 'Tag', Component: L_Tag },
  'target': { label: 'Target', Component: L_Target },
  'terminal': { label: 'Terminal', Component: L_Terminal },
  'text-search': { label: 'Text Search', Component: L_TextSearch },
  'ticket': { label: 'Ticket', Component: L_Ticket },
  'timer': { label: 'Timer', Component: L_Timer },
  'toggle-right': { label: 'Toggle Right', Component: L_ToggleRight },
  'trending-up': { label: 'Trending Up', Component: L_TrendingUp },
  'unplug': { label: 'Unplug', Component: L_Unplug },
  'upload': { label: 'Upload', Component: L_Upload },
  'user': { label: 'User', Component: L_User },
  'user-check': { label: 'User Check', Component: L_UserCheck },
  'user-cog': { label: 'User Cog', Component: L_UserCog },
  'users': { label: 'Users', Component: L_Users },
  'video': { label: 'Video', Component: L_Video },
  'volume-2': { label: 'Volume 2', Component: L_Volume2 },
  'wallet': { label: 'Wallet', Component: L_Wallet },
  'wand-sparkles': { label: 'Wand Sparkles', Component: L_WandSparkles },
  'waypoints': { label: 'Waypoints', Component: L_Waypoints },
  'webhook': { label: 'Webhook', Component: L_Webhook },
  'wifi': { label: 'Wifi', Component: L_Wifi },
  'workflow': { label: 'Workflow', Component: L_Workflow },
  'wrench': { label: 'Wrench', Component: L_Wrench },
  'x-circle': { label: 'X Circle', Component: L_XCircle },
  'zap': { label: 'Zap', Component: L_Zap },
}

const brandIcons: Record<string, SimpleIcon> = {
  'algolia': siAlgolia,
  'angular': siAngular,
  'ansible': siAnsible,
  'anthropic': siAnthropic,
  'apache': siApache,
  'apacheairflow': siApacheairflow,
  'apachecassandra': siApachecassandra,
  'apacheflink': siApacheflink,
  'apachekafka': siApachekafka,
  'apachepulsar': siApachepulsar,
  'apachespark': siApachespark,
  'apollographql': siApollographql,
  'appwrite': siAppwrite,
  'argo': siArgo,
  'astro': siAstro,
  'auth0': siAuth0,
  'backblaze': siBackblaze,
  'bitbucket': siBitbucket,
  'bun': siBun,
  'caddy': siCaddy,
  'celery': siCelery,
  'circleci': siCircleci,
  'claude': siClaude,
  'clerk': siClerk,
  'clickhouse': siClickhouse,
  'cloudflare': siCloudflare,
  'cloudinary': siCloudinary,
  'cockroachlabs': siCockroachlabs,
  'confluence': siConfluence,
  'consul': siConsul,
  'convex': siConvex,
  'databricks': siDatabricks,
  'datadog': siDatadog,
  'deepseek': siDeepseek,
  'deno': siDeno,
  'digitalocean': siDigitalocean,
  'discord': siDiscord,
  'django': siDjango,
  'docker': siDocker,
  'dotnet': siDotnet,
  'drizzle': siDrizzle,
  'duckdb': siDuckdb,
  'elastic': siElastic,
  'elasticsearch': siElasticsearch,
  'elixir': siElixir,
  'envoyproxy': siEnvoyproxy,
  'express': siExpress,
  'fastapi': siFastapi,
  'fastly': siFastly,
  'figma': siFigma,
  'firebase': siFirebase,
  'flask': siFlask,
  'fluentd': siFluentd,
  'flydotio': siFlydotio,
  'github': siGithub,
  'githubactions': siGithubactions,
  'gitlab': siGitlab,
  'go': siGo,
  'googlebigquery': siGooglebigquery,
  'googlecloud': siGooglecloud,
  'googlegemini': siGooglegemini,
  'grafana': siGrafana,
  'graphql': siGraphql,
  'haproxy': siHaproxy,
  'hashicorp': siHashicorp,
  'hasura': siHasura,
  'helm': siHelm,
  'hetzner': siHetzner,
  'huggingface': siHuggingface,
  'influxdb': siInfluxdb,
  'istio': siIstio,
  'jaeger': siJaeger,
  'javascript': siJavascript,
  'jenkins': siJenkins,
  'jira': siJira,
  'jupyter': siJupyter,
  'keycloak': siKeycloak,
  'kibana': siKibana,
  'kong': siKong,
  'kotlin': siKotlin,
  'kubernetes': siKubernetes,
  'langchain': siLangchain,
  'langgraph': siLanggraph,
  'laravel': siLaravel,
  'linear': siLinear,
  'linkerd': siLinkerd,
  'linux': siLinux,
  'livekit': siLivekit,
  'logstash': siLogstash,
  'mariadb': siMariadb,
  'meilisearch': siMeilisearch,
  'meta': siMeta,
  'milvus': siMilvus,
  'minio': siMinio,
  'mistralai': siMistralai,
  'mlflow': siMlflow,
  'modelcontextprotocol': siModelcontextprotocol,
  'mongodb': siMongodb,
  'mysql': siMysql,
  'natsdotio': siNatsdotio,
  'neo4j': siNeo4j,
  'neon': siNeon,
  'nestjs': siNestjs,
  'netlify': siNetlify,
  'newrelic': siNewrelic,
  'nextdotjs': siNextdotjs,
  'nginx': siNginx,
  'nodedotjs': siNodedotjs,
  'notion': siNotion,
  'nuxt': siNuxt,
  'okta': siOkta,
  'ollama': siOllama,
  'openapiinitiative': siOpenapiinitiative,
  'openjdk': siOpenjdk,
  'openrouter': siOpenrouter,
  'opensearch': siOpensearch,
  'opentelemetry': siOpentelemetry,
  'pagerduty': siPagerduty,
  'paypal': siPaypal,
  'perplexity': siPerplexity,
  'planetscale': siPlanetscale,
  'pocketbase': siPocketbase,
  'podman': siPodman,
  'postgresql': siPostgresql,
  'postman': siPostman,
  'prisma': siPrisma,
  'prometheus': siPrometheus,
  'pydantic': siPydantic,
  'python': siPython,
  'pytorch': siPytorch,
  'qdrant': siQdrant,
  'rabbitmq': siRabbitmq,
  'railway': siRailway,
  'ray': siRay,
  'react': siReact,
  'redis': siRedis,
  'remix': siRemix,
  'render': siRender,
  'replicate': siReplicate,
  'resend': siResend,
  'rubyonrails': siRubyonrails,
  'rust': siRust,
  'scikitlearn': siScikitlearn,
  'sentry': siSentry,
  'shopify': siShopify,
  'snowflake': siSnowflake,
  'socketdotio': siSocketdotio,
  'splunk': siSplunk,
  'spring': siSpring,
  'sqlite': siSqlite,
  'stripe': siStripe,
  'supabase': siSupabase,
  'svelte': siSvelte,
  'swagger': siSwagger,
  'tailwindcss': siTailwindcss,
  'temporal': siTemporal,
  'tensorflow': siTensorflow,
  'terraform': siTerraform,
  'timescale': siTimescale,
  'traefikproxy': siTraefikproxy,
  'trpc': siTrpc,
  'turso': siTurso,
  'typescript': siTypescript,
  'ubuntu': siUbuntu,
  'upstash': siUpstash,
  'vault': siVault,
  'vercel': siVercel,
  'vite': siVite,
  'vllm': siVllm,
  'vuedotjs': siVuedotjs,
  'webrtc': siWebrtc,
  'weightsandbiases': siWeightsandbiases,
}

/** Vendors absent from simple-icons (e.g. AWS, Azure) fall back to lucide equivalents. */
const iconAliases: Record<string, string> = {
  'si:aws': 'lucide:cloud',
  'si:amazonaws': 'lucide:cloud',
  'si:azure': 'lucide:cloud-cog',
  'si:microsoftazure': 'lucide:cloud-cog',
  'si:openai': 'lucide:sparkles',
  'si:pinecone': 'lucide:database-search',
  'si:weaviate': 'lucide:database-search',
  'si:chroma': 'lucide:database-search',
  'si:llamaindex': 'lucide:book-open',
  'si:cohere': 'lucide:brain',
  'si:slack': 'lucide:message-square',
  'si:twilio': 'lucide:send',
  'si:sendgrid': 'lucide:mail',
  'si:grpc': 'lucide:cable',
  'si:protobuf': 'lucide:binary',
  'si:dbt': 'lucide:workflow',
  'si:loki': 'lucide:scroll-text',
  'si:zipkin': 'lucide:route',
  'si:redpanda': 'lucide:radio',
  'si:typesense': 'lucide:search',
}

export interface IconEntry { id: string; label: string }

const allEntries: IconEntry[] = [
  ...Object.entries(lucideIcons).map(([k, v]) => ({ id: `lucide:${k}`, label: v.label })),
  ...Object.entries(brandIcons).map(([k, v]) => ({ id: `si:${k}`, label: v.title })),
]

export function resolveIconId(id: string): string {
  return iconAliases[id] ?? id
}

/** True if a built-in icon exists for id (or after alias resolution). */
export function hasIcon(id: string): boolean {
  if (id.startsWith('file:')) return id.length > 5
  const resolved = resolveIconId(id)
  if (resolved.startsWith('lucide:')) return resolved.slice(7) in lucideIcons
  if (resolved.startsWith('si:')) return resolved.slice(3) in brandIcons
  return false
}

/** Renders an <svg>, so it also works nested inside canvas SVG with x and y. */
export function Icon({ id, size = 16, x, y, color = 'currentColor' }: { id: string; size?: number; x?: number; y?: number; color?: string }) {
  const fileId = id.startsWith('file:') ? id.slice(5) : null
  const dataUrl = useStore((s) => (fileId ? s.doc.files[fileId]?.dataUrl : undefined))

  if (fileId) {
    if (!dataUrl) return null
    return (
      <svg x={x} y={y} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <image href={dataUrl} width={size} height={size} preserveAspectRatio="xMidYMid meet" />
      </svg>
    )
  }

  const resolved = resolveIconId(id)
  if (resolved.startsWith('si:')) {
    const brand = brandIcons[resolved.slice(3)]
    if (!brand) return null
    return (
      <svg x={x} y={y} width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true">
        <path d={brand.path} />
      </svg>
    )
  }

  const key = resolved.startsWith('lucide:') ? resolved.slice(7) : resolved
  const entry = lucideIcons[key]
  if (!entry) return null
  const Comp = entry.Component
  return <Comp x={x} y={y} width={size} height={size} size={size} color={color} strokeWidth={1.75} aria-hidden="true" />
}

/** Every built-in icon that matches, best first. */
export function searchIcons(query: string, limit = 60): IconEntry[] {
  const q = query.trim().toLowerCase()
  if (!q) return allEntries.slice(0, limit)
  const scored: { entry: IconEntry; score: number }[] = []
  for (const entry of allEntries) {
    const idLow = entry.id.toLowerCase()
    const labelLow = entry.label.toLowerCase()
    const slug = idLow.split(':')[1] ?? idLow
    let score = -1
    if (slug === q || labelLow === q || idLow === q) score = 0
    else if (slug.startsWith(q) || labelLow.startsWith(q)) score = 1
    else if (labelLow.includes(q) || slug.includes(q)) score = 2
    else if (idLow.includes(q)) score = 3
    if (score >= 0) scored.push({ entry, score })
  }
  scored.sort((a, b) => a.score - b.score || a.entry.label.localeCompare(b.entry.label))
  return scored.slice(0, limit).map((s) => s.entry)
}

export const lucideIconCount = Object.keys(lucideIcons).length
export const brandIconCount = Object.keys(brandIcons).length
