/**
 * Downloads official AWS, Azure, and Google Cloud architecture icon archives into a fresh temp
 * folder, safely extracts them with path-traversal guards, rejects unsafe SVGs, keeps artwork
 * completely unmodified, and writes public/clouds/{aws,azure,gcp}.json.
 *
 * Run with: bun scripts/cloud-icons.ts
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

type CloudId = 'aws' | 'azure' | 'gcp'
interface CloudIcon {
  id: string
  label: string
  short: string
  category: string
  keywords: string[]
  svg: string
}

const SOURCES = {
  aws: {
    url: 'https://d1.awsstatic.com/onedam/marketing-channels/website/public/shared/architecture-icon-release/Icon-package_07312026.5846e92413caa21490223536cc97f1269e44fa92.zip',
  },
  azure: {
    url: 'https://arch-center.azureedge.net/icons/Azure_Public_Service_Icons_V25.zip',
  },
  gcpCore: {
    url: 'https://services.google.com/fh/files/misc/core-products-icons.zip',
  },
  gcpCategory: {
    url: 'https://services.google.com/fh/files/misc/category-icons.zip',
  },
  gcpLegacy: {
    url: 'https://services.google.com/fh/files/misc/google-cloud-legacy-icons.zip',
  },
}

const OUT_DIR = path.resolve(process.cwd(), 'public', 'clouds')

/** Rejects SVGs with scripts, event handlers, foreignObject, or external references. */
function isSafeSvg(svg: string): boolean {
  if (!/<svg[\s>]/i.test(svg) || !/<\/svg>/i.test(svg)) return false
  if (/<script[\s>/]/i.test(svg)) return false
  if (/<foreignObject[\s>/]/i.test(svg)) return false
  if (/\son[a-z]+\s*=/i.test(svg)) return false
  if (/(?:xlink:)?href\s*=\s*["']\s*(?:https?:|\/\/|javascript:|data:text\/html)/i.test(svg)) return false
  if (/url\(\s*["']?\s*(?:https?:|\/\/|javascript:)/i.test(svg)) return false
  return true
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function titleCase(text: string): string {
  const acronyms: Record<string, string> = {
    ai: 'AI', api: 'API', apis: 'APIs', aws: 'AWS', cdn: 'CDN', ci: 'CI', cd: 'CD',
    cli: 'CLI', db: 'DB', dns: 'DNS', ec2: 'EC2', ecs: 'ECS', eks: 'EKS', emr: 'EMR',
    etl: 'ETL', gcp: 'GCP', gke: 'GKE', gpu: 'GPU', hpc: 'HPC', iam: 'IAM', id: 'ID',
    iot: 'IoT', ip: 'IP', kms: 'KMS', ml: 'ML', mq: 'MQ', msk: 'MSK', nat: 'NAT',
    os: 'OS', rds: 'RDS', s3: 'S3', sdk: 'SDK', ses: 'SES', sms: 'SMS', sns: 'SNS',
    sql: 'SQL', sqs: 'SQS', ssm: 'SSM', sso: 'SSO', tls: 'TLS', vm: 'VM', vms: 'VMs',
    vpc: 'VPC', vpn: 'VPN', waf: 'WAF',
  }
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      const lower = w.toLowerCase()
      if (acronyms[lower]) return acronyms[lower]
      if (/^[A-Z0-9]{2,}$/.test(w)) return w
      return w[0].toUpperCase() + w.slice(1)
    })
    .join(' ')
}

function cleanAwsCategory(dirName: string): string {
  return dirName
    .replace(/^(Arch_|Res_)/, '')
    .replace(/[-_]+/g, ' ')
    .trim()
}

function cleanAwsLabel(fileBase: string): string {
  let s = fileBase
    .replace(/^(Arch-Category_|Arch_|Res_)/, '')
    .replace(/_(16|32|48|64)(_(Dark|Light))?$/i, '')
    .replace(/_Dark$/i, '')
  s = s.replace(/_/g, ' ').replace(/-/g, ' ').replace(/\s+/g, ' ').trim()
  return s
}

function cleanAzureCategory(dirName: string): string {
  return titleCase(dirName.replace(/\+/g, '&').replace(/[-_]+/g, ' ').trim())
}

function cleanAzureLabel(fileBase: string): string {
  return fileBase
    .replace(/^\d+-icon-service-/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanGcpLabel(raw: string): string {
  return raw
    .replace(/-(512|256|128|64|48|32)(-color(-rgb)?)?$/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const KEYWORD_RULES: { match: RegExp; add: string[] }[] = [
  // AWS
  { match: /simple storage service|\bs3\b/i, add: ['s3', 'bucket', 'object storage', 'storage'] },
  { match: /\bec2\b/i, add: ['ec2', 'compute', 'vm', 'instance', 'server'] },
  { match: /relational database service|\brds\b/i, add: ['rds', 'database', 'sql', 'postgres', 'mysql'] },
  { match: /simple queue service|\bsqs\b/i, add: ['sqs', 'queue', 'messaging'] },
  { match: /simple notification service|\bsns\b/i, add: ['sns', 'notification', 'pubsub', 'topic'] },
  { match: /kubernetes service|\beks\b/i, add: ['eks', 'kubernetes', 'k8s', 'containers'] },
  { match: /elastic container service|\becs\b/i, add: ['ecs', 'containers', 'docker'] },
  { match: /dynamodb/i, add: ['dynamodb', 'ddb', 'nosql', 'database'] },
  { match: /lambda/i, add: ['lambda', 'serverless', 'function', 'faas'] },
  { match: /cloudfront/i, add: ['cloudfront', 'cdn', 'edge'] },
  { match: /route ?53/i, add: ['route53', 'dns', 'domain'] },
  { match: /elasticache/i, add: ['elasticache', 'redis', 'memcached', 'cache'] },
  { match: /api gateway/i, add: ['apigateway', 'api', 'gateway', 'rest'] },
  { match: /managed streaming.*kafka|\bmsk\b/i, add: ['msk', 'kafka', 'streaming'] },
  { match: /opensearch/i, add: ['opensearch', 'elasticsearch', 'search'] },
  { match: /\biam\b|identity and access/i, add: ['iam', 'auth', 'permissions', 'security'] },
  { match: /\bvpc\b|virtual private cloud/i, add: ['vpc', 'network', 'subnet'] },
  { match: /cloudwatch/i, add: ['cloudwatch', 'logs', 'metrics', 'monitoring'] },
  { match: /redshift/i, add: ['redshift', 'warehouse', 'analytics'] },
  { match: /kinesis/i, add: ['kinesis', 'streaming', 'events'] },
  { match: /sagemaker/i, add: ['sagemaker', 'ml', 'ai', 'machine learning'] },
  { match: /bedrock/i, add: ['bedrock', 'llm', 'ai', 'foundation model'] },
  { match: /aurora/i, add: ['aurora', 'rds', 'sql', 'postgres', 'mysql'] },
  { match: /fargate/i, add: ['fargate', 'serverless', 'containers'] },
  // Azure
  { match: /kubernetes services|\baks\b/i, add: ['aks', 'kubernetes', 'k8s', 'containers'] },
  { match: /cosmos/i, add: ['cosmos', 'cosmosdb', 'nosql', 'database'] },
  { match: /function apps?/i, add: ['functions', 'serverless', 'faas'] },
  { match: /service bus/i, add: ['servicebus', 'queue', 'messaging'] },
  { match: /event hubs?/i, add: ['eventhub', 'kafka', 'streaming'] },
  { match: /api management/i, add: ['apim', 'api', 'gateway'] },
  { match: /key vaults?/i, add: ['keyvault', 'secrets', 'kms', 'security'] },
  { match: /front door/i, add: ['frontdoor', 'cdn', 'waf', 'lb'] },
  { match: /cache for redis/i, add: ['redis', 'cache'] },
  { match: /storage accounts?/i, add: ['blob', 'storage', 'object storage'] },
  { match: /entra|active directory/i, add: ['entra', 'aad', 'auth', 'iam'] },
  // Google Cloud
  { match: /\bgke\b|kubernetes engine/i, add: ['gke', 'kubernetes', 'k8s', 'containers'] },
  { match: /bigquery/i, add: ['bigquery', 'bq', 'warehouse', 'analytics', 'sql'] },
  { match: /pub[\s/-]*sub/i, add: ['pubsub', 'pub/sub', 'queue', 'messaging', 'events'] },
  { match: /cloud run/i, add: ['cloudrun', 'serverless', 'containers'] },
  { match: /cloud storage/i, add: ['gcs', 'storage', 'bucket', 'object storage'] },
  { match: /cloud spanner|spanner/i, add: ['spanner', 'sql', 'database'] },
  { match: /cloud sql/i, add: ['cloudsql', 'sql', 'postgres', 'mysql', 'database'] },
  { match: /alloy ?db/i, add: ['alloydb', 'postgres', 'database'] },
  { match: /compute engine/i, add: ['gce', 'compute', 'vm'] },
  { match: /vertex ?ai/i, add: ['vertex', 'ai', 'ml', 'llm'] },
  { match: /memorystore/i, add: ['memorystore', 'redis', 'cache'] },
  { match: /apigee/i, add: ['apigee', 'api', 'gateway'] },
  { match: /firestore/i, add: ['firestore', 'nosql', 'database'] },
  { match: /bigtable/i, add: ['bigtable', 'nosql', 'database'] },
  { match: /cloud functions/i, add: ['functions', 'serverless', 'faas'] },
]

/** Ordered from most specific phrases to shorter ones so resource suffixes stay intact. */
const SHORT_PHRASES: [RegExp, string][] = [
  [/\bAmazon Simple Storage Service\b/gi, 'S3'],
  [/\bAmazon Elastic Compute Cloud\b/gi, 'EC2'],
  [/\bAmazon Relational Database Service\b/gi, 'RDS'],
  [/\bAmazon Simple Queue Service\b/gi, 'SQS'],
  [/\bAmazon Simple Notification Service\b/gi, 'SNS'],
  [/\bAmazon Simple Email Service\b/gi, 'SES'],
  [/\bAmazon Elastic Kubernetes Service\b/gi, 'EKS'],
  [/\bAmazon Elastic Container Service\b/gi, 'ECS'],
  [/\bAmazon Elastic Container Registry\b/gi, 'ECR'],
  [/\bAmazon Virtual Private Cloud\b/gi, 'VPC'],
  [/\bAmazon Elastic Block Store\b/gi, 'EBS'],
  [/\bAmazon Elastic File System\b/gi, 'EFS'],
  [/\bAmazon Managed Streaming for Apache Kafka\b/gi, 'MSK'],
  [/\bAmazon Managed Service for Apache Flink\b/gi, 'Flink'],
  [/\bAmazon OpenSearch Service\b/gi, 'OpenSearch'],
  [/\bAmazon API Gateway\b/gi, 'API Gateway'],
  [/\b(?:AWS )?Identity (?:and )?Access Management\b/gi, 'IAM'],
  [/^Amazon VPC Virtual private cloud VPC$/i, 'VPC'],
  [/^Function Apps$/i, 'Functions'],
  [/^MachinesAzureArc$/i, 'Arc Machines'],
  [/\bVirtual Machines\b/gi, 'VMs'],
  [/\bVirtual Machine\b/gi, 'VM'],
  [/\bAWS Key Management Service\b/gi, 'KMS'],
  [/\bAWS Systems Manager\b/gi, 'SSM'],
  [/\bAWS Elastic Beanstalk\b/gi, 'Elastic Beanstalk'],
  [/\bAWS Step Functions\b/gi, 'Step Functions'],
  [/\bAWS CloudFormation\b/gi, 'CloudFormation'],
  [/\bAWS Direct Connect\b/gi, 'Direct Connect'],
  [/\bAWS Secrets Manager\b/gi, 'Secrets Manager'],
  [/\bAWS Elastic Load Balancing\b/gi, 'ELB'],
  [/\bElastic Load Balancing\b/gi, 'ELB'],
  [/\bAzure Kubernetes Services?\b/gi, 'AKS'],
  [/^Kubernetes Services$/i, 'AKS'],
  [/\bAzure Cosmos DB\b/gi, 'Cosmos DB'],
  [/\bAzure Container Registry\b/gi, 'ACR'],
  [/\bAzure API Management\b/gi, 'APIM'],
  [/\bAzure Virtual Networks?\b/gi, 'VNet'],
  [/\bGoogle Kubernetes Engine\b/gi, 'GKE'],
  [/^Pubsub$/i, 'Pub/Sub'],
  [/\bCloud Pub[\s/]*Sub\b/gi, 'Pub/Sub'],
  [/\bBig Query\b/gi, 'BigQuery'],
]

function makeShortName(label: string): string {
  let s = label.trim()
  for (const [re, rep] of SHORT_PHRASES) {
    s = s.replace(re, rep)
  }

  // Drop vendor words anywhere ("Aurora Amazon Aurora Instance"), unless that leaves nothing or just "Cloud".
  const stripped = s
    .replace(/^(?:Google Cloud|Google)\s+/i, '')
    .replace(/\b(?:Amazon|AWS|Azure)\s+/gi, '')
    .trim()
  if (stripped && !/^cloud$/i.test(stripped)) {
    s = stripped
  }

  // Collapse a repeated leading phrase ("S3 S3 Bucket", "Backup Backup for CloudFormation").
  s = s.replace(/^(.+?)(?:\s+Service)?\s+\1(?=\s|$)/i, '$1')

  if (s.toLowerCase() === 'cosmosdb') s = 'Cosmos DB'
  return s || label.trim()
}

function ensureUniqueShorts(icons: CloudIcon[]): void {
  const byCat = new Map<string, Map<string, CloudIcon[]>>()
  for (const icon of icons) {
    const key = icon.category.toLowerCase()
    let map = byCat.get(key)
    if (!map) {
      map = new Map()
      byCat.set(key, map)
    }
    const shortKey = icon.short.toLowerCase()
    const list = map.get(shortKey) ?? []
    list.push(icon)
    map.set(shortKey, list)
  }

  for (const map of byCat.values()) {
    const taken = new Set(map.keys())
    for (const group of map.values()) {
      // The plainest official name keeps the short; the others fall back to their own name, then a number.
      group.sort((a, b) => a.label.length - b.label.length)
      for (const icon of group.slice(1)) {
        const own = icon.label.replace(/^(?:Amazon|AWS|Azure|Google Cloud|Google)\s+/i, '')
        let next = own
        for (let n = 2; taken.has(next.toLowerCase()); n++) next = `${own} (${n})`
        taken.add(next.toLowerCase())
        icon.short = next
      }
    }
  }
}

function categoryTier(category: string): number {
  const c = category.toLowerCase()
  if (c === 'legacy products') return 4
  if (c === 'groups') return 3
  if (c === 'categories') return 2
  if (c.startsWith('resources:')) return 1
  return 0
}

function buildKeywords(label: string, short: string, category: string, extra: string[] = []): string[] {
  const set = new Set<string>(extra.map((k) => k.toLowerCase()))
  for (const part of `${label} ${short} ${category}`.toLowerCase().split(/[^a-z0-9]+/)) {
    if (part.length >= 2) set.add(part)
  }
  const haystack = `${label} ${short} ${category}`
  for (const rule of KEYWORD_RULES) {
    if (rule.match.test(haystack)) {
      for (const kw of rule.add) set.add(kw)
    }
  }
  return Array.from(set).sort()
}

async function downloadFile(url: string, dest: string): Promise<void> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to download ${url}: HTTP ${res.status}`)
  const buf = new Uint8Array(await res.arrayBuffer())
  fs.writeFileSync(dest, buf)
}

/** Extracts zip safely with path-traversal rejection using .NET (Windows) or python3 (POSIX). */
function extractZipSafely(zipPath: string, outDir: string): void {
  fs.mkdirSync(outDir, { recursive: true })
  if (process.platform === 'win32') {
    const ps = `
Add-Type -AssemblyName System.IO.Compression.FileSystem
$arc = [System.IO.Compression.ZipFile]::OpenRead('${zipPath.replace(/'/g, "''")}')
$root = [System.IO.Path]::GetFullPath('${outDir.replace(/'/g, "''")}')
try {
  foreach ($e in $arc.Entries) {
    if ($e.FullName -match '^[\\\\/]|^[A-Za-z]:|\\.\\.[\\\\/]|^\\.\\.$') { continue }
    if ($e.FullName -match '__MACOSX') { continue }
    $dest = [System.IO.Path]::GetFullPath((Join-Path $root $e.FullName))
    if (-not $dest.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) { continue }
    if ($e.FullName.EndsWith('/') -or $e.FullName.EndsWith('\\')) {
      New-Item -ItemType Directory -Force -Path $dest | Out-Null
    } else {
      $parent = Split-Path -Parent $dest
      if (-not (Test-Path $parent)) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
      [System.IO.Compression.ZipFileExtensions]::ExtractToFile($e, $dest, $true)
    }
  }
} finally {
  $arc.Dispose()
}`
    const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', ps], { stdio: 'inherit' })
    if (r.status !== 0) throw new Error(`Failed to extract ${zipPath}`)
    return
  }

  const py = `
import os, sys, zipfile
zp, out = sys.argv[1], os.path.realpath(sys.argv[2])
with zipfile.ZipFile(zp) as z:
  for m in z.infolist():
    if '__MACOSX' in m.filename: continue
    dest = os.path.realpath(os.path.join(out, m.filename))
    if not (dest == out or dest.startswith(out + os.sep)): continue
    if m.is_dir(): os.makedirs(dest, exist_ok=True)
    else:
      os.makedirs(os.path.dirname(dest), exist_ok=True)
      with z.open(m) as src, open(dest, 'wb') as dst: dst.write(src.read())
`
  const r = spawnSync('python3', ['-c', py, zipPath, outDir], { stdio: 'inherit' })
  if (r.status !== 0) throw new Error(`Failed to extract ${zipPath}`)
}

function walkSvgs(dir: string): string[] {
  const out: string[] = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === '__MACOSX') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkSvgs(full))
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.svg')) out.push(full)
  }
  return out.sort()
}

function addUnique(list: CloudIcon[], seen: Set<string>, icon: CloudIcon): void {
  let id = icon.id
  if (seen.has(id)) {
    let n = 2
    while (seen.has(`${id}-${n}`)) n++
    id = `${id}-${n}`
  }
  seen.add(id)
  list.push({ ...icon, id })
}

function processAws(root: string): { icons: CloudIcon[]; rejected: number } {
  const icons: CloudIcon[] = []
  const seen = new Set<string>()
  let rejected = 0

  const topDirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
  const svcDir = topDirs.find((n) => n.startsWith('Architecture-Service-Icons'))
  const resDir = topDirs.find((n) => n.startsWith('Resource-Icons'))
  const catDir = topDirs.find((n) => n.startsWith('Category-Icons'))
  const grpDir = topDirs.find((n) => n.startsWith('Architecture-Group-Icons'))

  const collect = (files: string[], categoryFn: (rel: string) => string, skipDarkWithLight: boolean) => {
    // Light and dark variants sit in sibling folders, so match on the file name alone.
    const lightNames = new Set(files.map((f) => path.basename(f).toLowerCase().replace(/_light\.svg$/, '.svg')))
    for (const f of files) {
      const name = path.basename(f).toLowerCase()
      if (skipDarkWithLight && name.endsWith('_dark.svg') && lightNames.has(name.replace(/_dark\.svg$/, '.svg'))) continue
      const svg = fs.readFileSync(f, 'utf8').trim()
      if (!isSafeSvg(svg)) {
        rejected++
        continue
      }
      const rel = path.relative(root, f).replace(/\\/g, '/')
      const base = path.basename(f, path.extname(f))
      const label = cleanAwsLabel(base)
      const short = makeShortName(label)
      const category = categoryFn(rel)
      const id = `aws:${slug(category)}/${slug(label)}`
      addUnique(icons, seen, { id, label, short, category, keywords: buildKeywords(label, short, category, ['aws', 'amazon']), svg })
    }
  }

  // Service icons: largest standard size only (64)
  if (svcDir) {
    const files = walkSvgs(path.join(root, svcDir)).filter((f) => /[/\\]64[/\\]/.test(f))
    collect(files, (rel) => cleanAwsCategory(rel.split('/')[1] || 'Services'), true)
  }
  // Resource icons (48)
  if (resDir) {
    const files = walkSvgs(path.join(root, resDir))
    collect(files, (rel) => `Resources: ${cleanAwsCategory(rel.split('/')[1] || 'Resources')}`, true)
  }
  // Category icons: largest standard size only (64)
  if (catDir) {
    const files = walkSvgs(path.join(root, catDir)).filter((f) => /Arch-Category_64[/\\]/i.test(f))
    collect(files, () => 'Categories', true)
  }
  // Group icons (32)
  if (grpDir) {
    const files = walkSvgs(path.join(root, grpDir))
    collect(files, () => 'Groups', true)
  }

  ensureUniqueShorts(icons)
  icons.sort((a, b) =>
    categoryTier(a.category) - categoryTier(b.category) ||
    a.category.localeCompare(b.category) ||
    a.short.localeCompare(b.short),
  )
  return { icons, rejected }
}

function processAzure(root: string): { icons: CloudIcon[]; rejected: number } {
  const icons: CloudIcon[] = []
  const seen = new Set<string>()
  let rejected = 0

  const iconsRoot = path.join(root, 'Azure_Public_Service_Icons', 'Icons')
  for (const f of walkSvgs(iconsRoot)) {
    const svg = fs.readFileSync(f, 'utf8').trim()
    if (!isSafeSvg(svg)) {
      rejected++
      continue
    }
    const rel = path.relative(iconsRoot, f).replace(/\\/g, '/')
    const category = cleanAzureCategory(rel.split('/')[0] || 'General')
    const label = cleanAzureLabel(path.basename(f, path.extname(f)))
    const short = makeShortName(label)
    const id = `azure:${slug(category)}/${slug(label)}`
    addUnique(icons, seen, { id, label, short, category, keywords: buildKeywords(label, short, category, ['azure', 'microsoft']), svg })
  }

  ensureUniqueShorts(icons)
  icons.sort((a, b) =>
    categoryTier(a.category) - categoryTier(b.category) ||
    a.category.localeCompare(b.category) ||
    a.short.localeCompare(b.short),
  )
  return { icons, rejected }
}

function processGcp(coreRoot: string, catRoot: string, legacyRoot: string): { icons: CloudIcon[]; rejected: number } {
  const icons: CloudIcon[] = []
  const seen = new Set<string>()
  const coveredLabels = new Set<string>()
  let rejected = 0

  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^cloud/, '')

  // 1. Core product icons (current 512px)
  for (const f of walkSvgs(coreRoot)) {
    const svg = fs.readFileSync(f, 'utf8').trim()
    if (!isSafeSvg(svg)) { rejected++; continue }
    const rel = path.relative(coreRoot, f).replace(/\\/g, '/')
    const folder = rel.split('/')[1] || path.basename(f, '.svg')
    const label = folder === 'Unique Icons' ? cleanGcpLabel(path.basename(f, '.svg')) : folder.trim()
    const short = makeShortName(label)
    coveredLabels.add(norm(label))
    coveredLabels.add(norm(path.basename(f, '.svg')))
    const category = 'Core Products'
    const id = `gcp:core/${slug(label)}`
    addUnique(icons, seen, { id, label, short, category, keywords: buildKeywords(label, short, category, ['gcp', 'google cloud', 'google']), svg })
  }

  // 2. Category icons (current 512px)
  for (const f of walkSvgs(catRoot)) {
    const svg = fs.readFileSync(f, 'utf8').trim()
    if (!isSafeSvg(svg)) { rejected++; continue }
    const rel = path.relative(catRoot, f).replace(/\\/g, '/')
    const rawFolder = (rel.split('/')[1] || path.basename(f, '.svg')).replace(/_/g, '&').trim()
    const label = rawFolder
    const short = makeShortName(label)
    const category = 'Categories'
    const id = `gcp:category/${slug(label)}`
    addUnique(icons, seen, { id, label, short, category, keywords: buildKeywords(label, short, category, ['gcp', 'google cloud', 'google']), svg })
  }

  // 3. Legacy icons ONLY for products not already in core products
  for (const f of walkSvgs(legacyRoot)) {
    const base = path.basename(f, '.svg')
    const rawLabel = cleanGcpLabel(base)
    if (coveredLabels.has(norm(rawLabel)) || coveredLabels.has(norm(base))) continue
    const n = norm(rawLabel)
    if (n === 'googlekubernetesengine' || n === 'gke' || n === 'storage' || n === 'sql') continue
    const svg = fs.readFileSync(f, 'utf8').trim()
    if (!isSafeSvg(svg)) { rejected++; continue }
    const label = titleCase(rawLabel)
    const short = makeShortName(label)
    const category = 'Legacy Products'
    const id = `gcp:legacy/${slug(label)}`
    addUnique(icons, seen, { id, label, short, category, keywords: buildKeywords(label, short, category, ['gcp', 'google cloud', 'google', 'legacy']), svg })
  }

  ensureUniqueShorts(icons)
  icons.sort((a, b) => {
    const order: Record<string, number> = { 'Core Products': 0, Categories: 1, 'Legacy Products': 2 }
    return (order[a.category] ?? 9) - (order[b.category] ?? 9) || a.short.localeCompare(b.short)
  })
  return { icons, rejected }
}

function writePack(id: CloudId, icons: CloudIcon[], rejected: number): void {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const json = JSON.stringify(icons)
  const outPath = path.join(OUT_DIR, `${id}.json`)
  fs.writeFileSync(outPath, json, 'utf8')
  const rawBytes = Buffer.byteLength(json, 'utf8')
  const gzBytes = zlib.gzipSync(Buffer.from(json, 'utf8')).byteLength
  console.log(`${id}: ${icons.length} icons, rejected=${rejected}, raw=${(rawBytes / 1024).toFixed(1)} KiB, gzip=${(gzBytes / 1024).toFixed(1)} KiB`)
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'archboard-cloud-'))
  try {
    console.log(`Downloading official icon archives into ${tmp}...`)
    await Promise.all(
      Object.entries(SOURCES).map(([key, { url }]) => downloadFile(url, path.join(tmp, `${key}.zip`))),
    )
    for (const key of Object.keys(SOURCES)) {
      extractZipSafely(path.join(tmp, `${key}.zip`), path.join(tmp, key))
    }

    const aws = processAws(path.join(tmp, 'aws'))
    writePack('aws', aws.icons, aws.rejected)

    const azure = processAzure(path.join(tmp, 'azure'))
    writePack('azure', azure.icons, azure.rejected)

    const gcp = processGcp(path.join(tmp, 'gcpCore'), path.join(tmp, 'gcpCategory'), path.join(tmp, 'gcpLegacy'))
    writePack('gcp', gcp.icons, gcp.rejected)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
