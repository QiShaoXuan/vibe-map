import test from 'node:test'
import assert from 'node:assert/strict'
import { detectSystemLocale, getLocale, resolveLocale, setLocale, styleName, t, translateIssue } from '../../src/ui/i18n.ts'
import { ARCH_CATALOG_BY_LOCALE, DIAGNOSTIC_CATALOG_BY_LOCALE, GUIDE_TEXT } from '../../src/ui/guide-content.ts'

function testSystemLanguageDetection() {
  assert.equal(detectSystemLocale(['zh-CN', 'en-US']), 'zh')
  assert.equal(detectSystemLocale(['zh-Hans-CN']), 'zh')
  assert.equal(detectSystemLocale(['zh-TW']), 'zh')
  assert.equal(detectSystemLocale(['en-US', 'zh-CN']), 'en')
  assert.equal(detectSystemLocale(['ja-JP']), 'en')
  assert.equal(detectSystemLocale([]), 'en')
  assert.equal(resolveLocale('auto', ['zh-CN']), 'zh')
  assert.equal(resolveLocale('auto', ['en-GB']), 'en')
  assert.equal(resolveLocale('en', ['zh-CN']), 'en')
  assert.equal(resolveLocale('zh', ['en-US']), 'zh')
}

function testTranslationsAndIssues() {
  const prev = getLocale()
  try {
    setLocale('en')
    assert.equal(t('repoScore'), 'Repository Score')
    assert.equal(t('cyclesBtn', { n: 3 }), '3 cycles')
    assert.equal(styleName('TypeScript'), 'Glass Curtain')
    assert.equal(styleName('Java'), 'Dougong Pagoda')
    assert.equal(
      translateIssue('跨区循环依赖 · 3 个模块互相可达'),
      'Cross-district cycle · 3 mutually reachable modules'
    )
    assert.equal(
      translateIssue('复杂度长尾 · 文件复杂度 P95 为 42'),
      'Complexity tail · file cognitive P95 is 42'
    )
    assert.equal(
      translateIssue('高复杂度热点 · 近期有 8 次提交改动'),
      'Churn hotspot · 8 recent commits touched this module'
    )
    assert.equal(
      translateIssue('隐性耦合 · 与 2 个无直接依赖的模块频繁同改'),
      'Hidden coupling · frequently co-changed with 2 unlinked modules'
    )
    assert.equal(ARCH_CATALOG_BY_LOCALE.en.length, 12)
    assert.equal(DIAGNOSTIC_CATALOG_BY_LOCALE.en.length, 11)
    assert.equal(GUIDE_TEXT.en.tabs.length, 5)

    setLocale('zh')
    assert.equal(t('repoScore'), '仓库综合评分')
    assert.equal(styleName('TypeScript'), '玻璃幕墙')
    assert.equal(translateIssue('跨区循环依赖 · 3 个模块互相可达'), '跨区循环依赖 · 3 个模块互相可达')
  } finally {
    setLocale(prev)
  }
}

test('根据系统语言列表自动选择默认中文或英文，并支持手动覆盖', testSystemLanguageDetection)
test('中英双语字典、12 种建筑风格译名与结构诊断文案翻译正确', testTranslationsAndIssues)
