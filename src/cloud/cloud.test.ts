import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, test } from 'vitest'
import { beginGesture, commitGesture, emptyDoc, loadDoc, undo, useStore } from '../core/store'
import type { NodeElement } from '../core/types'
import { decodeBinary, encodeBinary, parseFileText, serializeJson } from '../io'
import { clouds, iconDataUrl, insertCloudIcon, searchCloud, type CloudIcon, type CloudId } from './index'

function readPack(id: CloudId): CloudIcon[] {
  const filePath = path.resolve(process.cwd(), 'public', 'clouds', `${id}.json`)
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as CloudIcon[]
}

function isSafeSvg(svg: string): boolean {
  if (!/<svg[\s>]/i.test(svg) || !/<\/svg>/i.test(svg)) return false
  if (/<script[\s>/]/i.test(svg)) return false
  if (/<foreignObject[\s>/]/i.test(svg)) return false
  if (/\son[a-z]+\s*=/i.test(svg)) return false
  if (/(?:xlink:)?href\s*=\s*["']\s*(?:https?:|\/\/|javascript:|data:text\/html)/i.test(svg)) return false
  if (/url\(\s*["']?\s*(?:https?:|\/\/|javascript:)/i.test(svg)) return false
  return true
}

beforeEach(() => loadDoc(emptyDoc('Cloud Test')))

describe('generated cloud icon packs', () => {
  test('counts match metadata and every icon has unique id, label, and safe SVG', () => {
    for (const meta of clouds) {
      const icons = readPack(meta.id)
      expect(icons.length).toBe(meta.count)
      expect(icons.length).toBeGreaterThan(0)

      const ids = new Set<string>()
      for (const icon of icons) {
        expect(icon.id.trim().length).toBeGreaterThan(0)
        expect(ids.has(icon.id)).toBe(false)
        ids.add(icon.id)
        expect(icon.label.trim().length).toBeGreaterThan(0)
        expect(icon.category.trim().length).toBeGreaterThan(0)
        expect(Array.isArray(icon.keywords)).toBe(true)
        expect(isSafeSvg(icon.svg)).toBe(true)
      }
    }
  })

  test('common engineer search terms find the right icons', () => {
    const aws = readPack('aws')
    const azure = readPack('azure')
    const gcp = readPack('gcp')

    expect(searchCloud(aws, 's3').some((i) => /simple storage service/i.test(i.label))).toBe(true)
    expect(searchCloud(aws, 'ec2').some((i) => /\bec2\b/i.test(i.label))).toBe(true)
    expect(searchCloud(aws, 'rds').some((i) => /relational database|rds/i.test(i.label))).toBe(true)
    expect(searchCloud(aws, 'sqs').some((i) => /simple queue service/i.test(i.label))).toBe(true)
    expect(searchCloud(aws, 'eks').some((i) => /kubernetes service/i.test(i.label))).toBe(true)

    expect(searchCloud(azure, 'aks').some((i) => /kubernetes/i.test(i.label))).toBe(true)
    expect(searchCloud(azure, 'cosmos').some((i) => /cosmos/i.test(i.label))).toBe(true)

    expect(searchCloud(gcp, 'gke').some((i) => /\bgke\b|kubernetes/i.test(i.label))).toBe(true)
    expect(searchCloud(gcp, 'pubsub').some((i) => /pub/i.test(i.label))).toBe(true)
    expect(searchCloud(gcp, 'bigquery').some((i) => /bigquery/i.test(i.label))).toBe(true)
  })

  test('short names are unique per category and drop vendor prefixes', () => {
    for (const meta of clouds) {
      const icons = readPack(meta.id)
      const keys = icons.map((i) => `${i.category}/${i.short}`.toLowerCase())
      expect(new Set(keys).size).toBe(keys.length)
      // "AWS Cloud" is the group's actual name: without the prefix nothing but "Cloud" is left.
      expect(icons.filter((i) => /^(amazon|aws|azure|google)\b/i.test(i.short) && i.short !== 'AWS Cloud')).toEqual([])
    }
  })

  test('the service itself ranks first', () => {
    const first = (id: CloudId, q: string) => searchCloud(readPack(id), q)[0]
    for (const [cloud, q, short] of [
      ['aws', 's3', 'S3'],
      ['aws', 'lambda', 'Lambda'],
      ['aws', 'iam role', 'IAM Role'],
      ['azure', 'cosmos', 'Cosmos DB'],
      ['azure', 'aks', 'AKS'],
      ['azure', 'vm', 'VM'],
      ['gcp', 'gke', 'GKE'],
      ['gcp', 'bigquery', 'BigQuery'],
    ] as const) {
      expect(first(cloud, q).short, q).toBe(short)
      expect(first(cloud, q).category.startsWith('Resources:'), q).toBe(q === 'iam role')
    }
    expect(searchCloud(readPack('aws'), 's3').map((i) => i.short)).toContain('S3 Bucket')
  })

  test('insertCloudIcon joins a gesture that is already open', () => {
    const icon = readPack('gcp')[0]
    beginGesture()
    insertCloudIcon(icon, { x: 0, y: 0 })
    expect(useStore.getState().gesture).not.toBeNull()
    expect(useStore.getState().past).toHaveLength(0)
    commitGesture()
    expect(useStore.getState().past).toHaveLength(1)
  })

  test('insertCloudIcon embeds base64 SVG, reuses file entry, is one undo step, and round-trips through JSON and .archb', async () => {
    const aws = readPack('aws')
    const s3 = searchCloud(aws, 's3').find((i) => /simple storage service/i.test(i.label))!
    expect(s3).toBeDefined()

    const dataUrl = iconDataUrl(s3)
    expect(dataUrl.startsWith('data:image/svg+xml;base64,')).toBe(true)

    const [id1] = insertCloudIcon(s3, { x: 100, y: 100 })
    expect(useStore.getState().past).toHaveLength(1)
    const el1 = useStore.getState().doc.elements.find((e) => e.id === id1) as NodeElement
    expect(el1.text).toBe('S3')
    expect(el1.subtitle).toBe(s3.label)
    expect(el1.style.align).toBe('left')
    expect(el1.icon?.startsWith('file:')).toBe(true)
    const fileId = el1.icon!.slice('file:'.length)
    expect(Object.keys(useStore.getState().doc.files)).toEqual([fileId])
    expect(useStore.getState().doc.files[fileId].dataUrl).toBe(dataUrl)

    // Inserting same icon again reuses the existing doc.files entry.
    const [id2] = insertCloudIcon(s3, { x: 320, y: 100 })
    const el2 = useStore.getState().doc.elements.find((e) => e.id === id2) as NodeElement
    expect(el2.icon).toBe(el1.icon)
    expect(Object.keys(useStore.getState().doc.files)).toHaveLength(1)
    expect(useStore.getState().past).toHaveLength(2)

    // JSON and binary .archb round trips preserve embedded icon and node reference without the pack.
    const doc = useStore.getState().doc
    const fromJson = parseFileText(serializeJson(doc))
    expect(fromJson.files[fileId].dataUrl).toBe(dataUrl)
    expect((fromJson.elements.find((e) => e.id === id1) as NodeElement).icon).toBe(`file:${fileId}`)

    const bin = await encodeBinary(doc)
    const fromBin = await decodeBinary(bin)
    expect(fromBin.files[fileId].dataUrl).toBe(dataUrl)
    expect((fromBin.elements.find((e) => e.id === id1) as NodeElement).icon).toBe(`file:${fileId}`)

    // Single undo removes the second insertion cleanly.
    undo()
    expect(useStore.getState().doc.elements).toHaveLength(1)
  })
})
