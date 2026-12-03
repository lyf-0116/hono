import { Hono } from '../../src'
import { getRouterName, inspectRoute } from '../../src/helper/dev'
import { RegExpRouter } from '../../src/router/reg-exp-router'
import { SmartRouter } from '../../src/router/smart-router'
import { TrieRouter } from '../../src/router/trie-router'

describe('SmartRouter read-only inspection (node runtime)', () => {
  it('resolves the router name without building and still serves new routes', async () => {
    const app = new Hono()
    app.get('/users/:id', (c) => c.text(c.req.param('id')))

    expect(getRouterName(app)).toBe('SmartRouter + RegExpRouter')

    app.get('/after-name', (c) => c.text('after'))

    const after = await app.request('/after-name')
    expect(after.status).toBe(200)
    expect(await after.text()).toBe('after')

    const user = await app.request('/users/7')
    expect(user.status).toBe(200)
    expect(await user.text()).toBe('7')
  })

  it('reports the candidate selection and the exact handler chain', () => {
    const app = new Hono()
    app.use('*', function audit(_c, next) {
      return next()
    })
    app.get(
      '/dup',
      function one(c) {
        return c.text('one')
      },
      function two(c) {
        return c.text('two')
      }
    )
    app.get('/dup', function three(c) {
      return c.text('three')
    })

    const query = inspectRoute(app, 'GET', '/dup')

    expect(query.routerName).toBe('SmartRouter + RegExpRouter')
    expect(query.selectedRouter).toBe('RegExpRouter')
    expect(query.candidates.map((candidate) => candidate.name)).toEqual([
      'RegExpRouter',
      'TrieRouter',
    ])
    expect(query.handlerCount).toBe(4)
    expect(query.handlers.map((handler) => handler.name)).toEqual(['audit', 'one', 'two', 'three'])
    expect(query.group?.count).toBe(3)
    expect(query.group?.repeated).toBe(true)
  })

  it('falls back to TrieRouter for unsupported RegExp paths in the dry run', () => {
    const router = new SmartRouter<string>({
      routers: [new RegExpRouter<string>(), new TrieRouter<string>()],
    })
    router.add('GET', '/files/:name{.*}', 'file')

    const inspection = router.inspect('GET', '/files/a/b')
    expect(inspection.name).toBe('SmartRouter + TrieRouter')
    expect(inspection.activeName).toBe('TrieRouter')
    expect(inspection.handlers).toEqual(['file'])
    expect(inspection.candidates[0]).toMatchObject({
      name: 'RegExpRouter',
      accepts: false,
    })

    // The pending table is retained: a real match still works.
    expect(router.match('GET', '/files/a/b')[0].map(([handler]) => handler)).toEqual(['file'])
  })
})
