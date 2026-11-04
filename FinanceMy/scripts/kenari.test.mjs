import assert from 'node:assert/strict'
import test from 'node:test'
import { setTimeout } from 'node:timers/promises'
import { kenariCompletion } from '../netlify/functions/_lib/kenari.mjs'

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }
}

test('uses the configured Kenari model when it is healthy', async () => {
  const requestedModels = []
  const content = await kenariCompletion([{ role: 'user', content: 'Hai' }], {
    apiKey: 'test-key',
    model: 'FinanceMy',
    fallbackModel: 'kenari-free',
    fetchImpl: async (_url, options) => {
      requestedModels.push(JSON.parse(options.body).model)
      return response(200, { choices: [{ message: { content: 'Halo' } }] })
    },
  })

  assert.equal(content, 'Halo')
  assert.deepEqual(requestedModels, ['FinanceMy'])
})

test('falls back when the configured Kenari route returns 503', async () => {
  const requestedModels = []
  const content = await kenariCompletion([{ role: 'user', content: 'Hai' }], {
    apiKey: 'test-key',
    model: 'FinanceMy',
    fallbackModel: 'kenari-free',
    fetchImpl: async (_url, options) => {
      const requestedModel = JSON.parse(options.body).model
      requestedModels.push(requestedModel)
      if (requestedModel === 'FinanceMy') {
        return response(503, { error: { code: 'all_providers_failed' } })
      }
      return response(200, { choices: [{ message: { content: 'Halo dari cadangan' } }] })
    },
  })

  assert.equal(content, 'Halo dari cadangan')
  assert.deepEqual(requestedModels, ['FinanceMy', 'kenari-free'])
})

test('does not hide a non-retryable Kenari error', async () => {
  let calls = 0
  await assert.rejects(
    kenariCompletion([{ role: 'user', content: 'Hai' }], {
      apiKey: 'test-key',
      model: 'FinanceMy',
      fallbackModel: 'kenari-free',
      fetchImpl: async () => {
        calls += 1
        return response(400, { error: { code: 'invalid_request_error' } })
      },
    }),
    /Kenari HTTP 400 \(invalid_request_error\)/,
  )
  assert.equal(calls, 1)
})

for (const [status, code] of [[400, 'model_not_found'], [404, 'model_not_found']]) {
  test(`falls back when a model or route is unavailable (${status})`, async () => {
    const models = []
    const content = await kenariCompletion([], {
      apiKey: 'test-key', model: 'unavailable', fallbackModel: 'kenari-free',
      fetchImpl: async (_url, options) => {
        models.push(JSON.parse(options.body).model)
        return models.length === 1 ? response(status, { error: { code } })
          : response(200, { choices: [{ message: { content: 'Analisis tersedia' }, finish_reason: 'stop' }] })
      },
    })
    assert.equal(content, 'Analisis tersedia')
    assert.deepEqual(models, ['unavailable', 'kenari-free'])
  })
}

for (const choice of [
  { message: { content: '', reasoning: 'PRIVATE REASONING' }, finish_reason: 'length' },
  { message: { content: '   ' }, finish_reason: 'stop' },
  { message: { content: 'Jawaban yang terpotong' }, finish_reason: 'length' },
]) {
  test(`falls back instead of returning an empty or truncated answer (${JSON.stringify(choice.finish_reason)}, ${Boolean(choice.message.content.trim())})`, async () => {
    let calls = 0
    const content = await kenariCompletion([], {
      apiKey: 'test-key', model: 'primary', fallbackModel: 'backup',
      fetchImpl: async () => response(200, { choices: [++calls === 1 ? choice : { message: { content: 'Analisis lengkap' }, finish_reason: 'stop' }] }),
    })
    assert.equal(content, 'Analisis lengkap')
    assert.equal(calls, 2)
  })
}

test('reserves time for the fallback when the primary model times out', async () => {
  const models = []
  const content = await kenariCompletion([], {
    apiKey: 'test-key', model: 'slow', fallbackModel: 'backup', timeoutMs: 200,
    fetchImpl: async (_url, options) => {
      models.push(JSON.parse(options.body).model)
      if (models.length === 1) await setTimeout(500, null, { signal: options.signal })
      return response(200, { choices: [{ message: { content: 'Analisis cadangan' } }] })
    },
  })
  assert.equal(content, 'Analisis cadangan')
  assert.deepEqual(models, ['slow', 'backup'])
})

test('falls back after a network failure and forwards reasoning controls', async () => {
  const bodies = []
  const content = await kenariCompletion([], {
    apiKey: 'test-key', model: 'offline', fallbackModel: 'backup', reasoning: { enabled: false },
    fetchImpl: async (_url, options) => {
      bodies.push(JSON.parse(options.body))
      if (bodies.length === 1) throw new TypeError('fetch failed')
      return response(200, { choices: [{ message: { content: 'Analisis cadangan' } }] })
    },
  })
  assert.equal(content, 'Analisis cadangan')
  assert.deepEqual(bodies.map(body => body.reasoning), [{ enabled: false }, { enabled: false }])
})
