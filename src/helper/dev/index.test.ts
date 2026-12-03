import { getRouterName, groupRoutes, inspectRoute, inspectRoutes, queryRoute, showRoutes } from '.'
import { Hono } from '../../hono'
import { RegExpRouter } from '../../router/reg-exp-router'
import { TrieRouter } from '../../router/trie-router'
import type { Handler, MiddlewareHandler } from '../../types'

const namedMiddleware: MiddlewareHandler = (_, next) => next()
const namedHandler: Handler = (c) => c.text('hi')
const app = new Hono()
  .use('*', (_c, next) => next())
  .get(
    '/',
    (_, next) => next(),
    (c) => c.text('hi')
  )
  .get('/named', namedMiddleware, namedHandler)
  .post('/', (c) => c.text('hi'))
  .put('/', (c) => c.text('hi'))
  .patch('/', (c) => c.text('hi'))
  .delete('/', (c) => c.text('hi'))
  .options('/', (c) => c.text('hi'))
  .get('/static', () => new Response('hi'))

describe('inspectRoutes()', () => {
  it('should return correct data', async () => {
    expect(inspectRoutes(app)).toEqual([
      { path: '/*', method: 'ALL', name: '[middleware]', isMiddleware: true },
      { path: '/', method: 'GET', name: '[middleware]', isMiddleware: true },
      { path: '/', method: 'GET', name: '[handler]', isMiddleware: false },
      { path: '/named', method: 'GET', name: 'namedMiddleware', isMiddleware: true },
      { path: '/named', method: 'GET', name: 'namedHandler', isMiddleware: false },
      { path: '/', method: 'POST', name: '[handler]', isMiddleware: false },
      { path: '/', method: 'PUT', name: '[handler]', isMiddleware: false },
      { path: '/', method: 'PATCH', name: '[handler]', isMiddleware: false },
      { path: '/', method: 'DELETE', name: '[handler]', isMiddleware: false },
      { path: '/', method: 'OPTIONS', name: '[handler]', isMiddleware: false },
      { path: '/static', method: 'GET', name: '[handler]', isMiddleware: false },
    ])
  })

  it('should return [handler] also for sub app', async () => {
    const subApp = new Hono()

    subApp.get('/', (c) => c.json(0))
    subApp.onError((_, c) => c.json(0))

    const mainApp = new Hono()
    mainApp.route('/', subApp)
    expect(inspectRoutes(mainApp)).toEqual([
      {
        isMiddleware: false,
        method: 'GET',
        name: '[handler]',
        path: '/',
      },
    ])
  })
})

describe('showRoutes()', () => {
  let logs: string[] = []

  let originalLog: typeof console.log
  beforeAll(() => {
    originalLog = console.log
    console.log = (...args) => logs.push(...args)
  })
  afterAll(() => {
    console.log = originalLog
  })

  beforeEach(() => {
    logs = []
  })
  it('should render simple output', async () => {
    showRoutes(app)
    expect(logs).toEqual([
      '\x1b[32mGET\x1b[0m      /',
      '\x1b[32mGET\x1b[0m      /named',
      '\x1b[32mPOST\x1b[0m     /',
      '\x1b[32mPUT\x1b[0m      /',
      '\x1b[32mPATCH\x1b[0m    /',
      '\x1b[32mDELETE\x1b[0m   /',
      '\x1b[32mOPTIONS\x1b[0m  /',
      '\x1b[32mGET\x1b[0m      /static',
    ])
  })

  it('should render output includes handlers and middlewares', async () => {
    showRoutes(app, { verbose: true })
    expect(logs).toEqual([
      '\x1b[32mALL\x1b[0m      /*',
      '           [middleware]',
      '\x1b[32mGET\x1b[0m      /',
      '           [middleware]',
      '           [handler]',
      '\x1b[32mGET\x1b[0m      /named',
      '           namedMiddleware',
      '           namedHandler',
      '\x1b[32mPOST\x1b[0m     /',
      '           [handler]',
      '\x1b[32mPUT\x1b[0m      /',
      '           [handler]',
      '\x1b[32mPATCH\x1b[0m    /',
      '           [handler]',
      '\x1b[32mDELETE\x1b[0m   /',
      '           [handler]',
      '\x1b[32mOPTIONS\x1b[0m  /',
      '           [handler]',
      '\x1b[32mGET\x1b[0m      /static',
      '           [handler]',
    ])
  })

  it('should render not colorized output', async () => {
    showRoutes(app, { colorize: false })
    expect(logs).toEqual([
      'GET      /',
      'GET      /named',
      'POST     /',
      'PUT      /',
      'PATCH    /',
      'DELETE   /',
      'OPTIONS  /',
      'GET      /static',
    ])
  })
})

describe('showRoutes() in NO_COLOR', () => {
  let logs: string[] = []

  let originalLog: typeof console.log
  beforeAll(() => {
    vi.stubEnv('NO_COLOR', '1')
    originalLog = console.log
    console.log = (...args) => logs.push(...args)
  })
  afterAll(() => {
    vi.unstubAllEnvs()
    console.log = originalLog
  })

  beforeEach(() => {
    logs = []
  })
  it('should render not colorized output', async () => {
    showRoutes(app)
    expect(logs).toEqual([
      'GET      /',
      'GET      /named',
      'POST     /',
      'PUT      /',
      'PATCH    /',
      'DELETE   /',
      'OPTIONS  /',
      'GET      /static',
    ])
  })
  it('should render colorized output if colorize: true', async () => {
    showRoutes(app, { colorize: true })
    expect(logs).toEqual([
      '\x1b[32mGET\x1b[0m      /',
      '\x1b[32mGET\x1b[0m      /named',
      '\x1b[32mPOST\x1b[0m     /',
      '\x1b[32mPUT\x1b[0m      /',
      '\x1b[32mPATCH\x1b[0m    /',
      '\x1b[32mDELETE\x1b[0m   /',
      '\x1b[32mOPTIONS\x1b[0m  /',
      '\x1b[32mGET\x1b[0m      /static',
    ])
  })
})

describe('getRouterName()', () => {
  it('Should return the correct router name', async () => {
    const app = new Hono({
      router: new RegExpRouter(),
    })
    expect(getRouterName(app)).toBe('RegExpRouter')
  })
})

describe('getRouterName() without a committing match', () => {
  it('resolves the default SmartRouter name and keeps registering routes', async () => {
    const app = new Hono()
    app.get('/users/:id', (c) => c.text(c.req.param('id')))

    expect(getRouterName(app)).toBe('SmartRouter + RegExpRouter')

    // The previous implementation called match('GET', '/'), which built the
    // SmartRouter and made every later add() throw "matcher already built".
    app.get('/after-name', (c) => c.text('after'))

    const after = await app.request('/after-name')
    expect(after.status).toBe(200)
    expect(await after.text()).toBe('after')

    const user = await app.request('/users/42')
    expect(user.status).toBe(200)
    expect(await user.text()).toBe('42')
  })

  it('reports the TrieRouter selection for routes RegExpRouter cannot compile', async () => {
    const app = new Hono()
    app.get('/files/:name{.*}', (c) => c.text('file'))

    expect(getRouterName(app)).toBe('SmartRouter + TrieRouter')

    app.get('/later', (c) => c.text('later'))
    const res = await app.request('/files/a/b')
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('file')

    const later = await app.request('/later')
    expect(later.status).toBe(200)
    expect(await later.text()).toBe('later')
  })

  it('returns the static name of a concrete router passed directly', () => {
    const app = new Hono({ router: new TrieRouter() })
    expect(getRouterName(app)).toBe('TrieRouter')
    // A concrete router is not built by getRouterName either.
    expect(app.router.name).toBe('TrieRouter')
  })
})

describe('groupRoutes() merged registration view', () => {
  it('groups by method + path and marks repeated keys', () => {
    const app = new Hono()
    app.get('/dup', () => new Response('a'))
    app.get('/dup', () => new Response('b'))
    app.get('/single', () => new Response('c'))

    const groups = groupRoutes(app)
    expect(groups).toHaveLength(2)

    const dup = groups.find((group) => group.method === 'GET' && group.path === '/dup')!
    expect(dup.count).toBe(2)
    expect(dup.repeated).toBe(true)
    expect(dup.routes).toHaveLength(2)

    const single = groups.find((group) => group.path === '/single')!
    expect(single.count).toBe(1)
    expect(single.repeated).toBe(false)

    expect(groups.reduce((total, group) => total + group.count, 0)).toBe(inspectRoutes(app).length)
  })

  it('keeps stacked handlers from one fluent call under one group', () => {
    const app = new Hono()
    app.get(
      '/stacked',
      function stackedMiddleware(_c, next) {
        return next()
      },
      function stackedHandler(c) {
        return c.text('ok')
      }
    )

    const group = groupRoutes(app).find((item) => item.path === '/stacked')!
    expect(group.count).toBe(2)
    expect(group.repeated).toBe(true)
    expect(group.routes.map((route) => route.name)).toEqual(['stackedMiddleware', 'stackedHandler'])
  })
})

describe('inspectRoute() read-only query', () => {
  it('answers who would be selected, the candidates, and the handler count', () => {
    const app = new Hono()
    app.use('*', function auditMiddleware(_c, next) {
      return next()
    })
    app.get(
      '/dup',
      function firstHandler(c) {
        return c.text('first')
      },
      function secondHandler(c) {
        return c.text('second')
      }
    )
    app.get('/dup', function duplicateHandler(c) {
      return c.text('duplicate')
    })

    const query = inspectRoute(app, 'get', '/dup')

    expect(query.method).toBe('GET')
    expect(query.built).toBe(false)
    expect(query.routerName).toBe('SmartRouter + RegExpRouter')
    expect(query.selectedRouter).toBe('RegExpRouter')
    expect(query.candidates.map((candidate) => candidate.name)).toEqual([
      'RegExpRouter',
      'TrieRouter',
    ])
    expect(query.candidates[0].selected).toBe(true)
    expect(query.matched).toBe(true)

    // The effective chain includes the global '*' middleware plus the three
    // handler records attached to GET /dup (two from one call, one repeated).
    expect(query.handlerCount).toBe(4)
    expect(query.handlers.map((handler) => handler.name)).toEqual([
      'auditMiddleware',
      'firstHandler',
      'secondHandler',
      'duplicateHandler',
    ])
    expect(query.handlers[0]).toMatchObject({
      name: 'auditMiddleware',
      isMiddleware: true,
      method: 'ALL',
      path: '/*',
    })
    expect(query.handlers.slice(1).every((handler) => !handler.isMiddleware)).toBe(true)
    expect(query.handlers[1]).toMatchObject({ method: 'GET', path: '/dup' })

    // The merged ledger group separates the exact-key registrations from the
    // matcher's stacked execution chain.
    expect(query.group).toMatchObject({
      method: 'GET',
      path: '/dup',
      count: 3,
      repeated: true,
    })
    expect(query.group!.routes.map((route) => route.name)).toEqual([
      'firstHandler',
      'secondHandler',
      'duplicateHandler',
    ])

    expect(query.groups).toEqual(groupRoutes(app))
    expect(queryRoute).toBe(inspectRoute)
    expect(queryRoute(app, 'GET', '/dup').handlerCount).toBe(query.handlerCount)
  })

  it('reports duplicate same method+path registration as two handlers', () => {
    const app = new Hono()
    app.get('/x', () => new Response('a'))
    app.get('/x', () => new Response('b'))

    const query = inspectRoute(app, 'GET', '/x')

    expect(query.group?.count).toBe(2)
    expect(query.group?.repeated).toBe(true)
    expect(query.handlerCount).toBe(2)
    expect(query.handlers.map((handler) => handler.name)).toEqual(['[handler]', '[handler]'])
  })

  it('reports no match for an unknown path without throwing', () => {
    const app = new Hono()
    app.get('/known', (c) => c.text('known'))

    const query = inspectRoute(app, 'POST', '/missing')

    expect(query.matched).toBe(false)
    expect(query.handlerCount).toBe(0)
    expect(query.handlers).toEqual([])
    expect(query.group).toBeNull()
    expect(query.routerName).toBe('SmartRouter + RegExpRouter')
    expect(query.groups.map((group) => group.path)).toEqual(['/known'])
  })

  it('is side-effect free: routes can be added and served after querying', async () => {
    const app = new Hono()
    app.get('/a', (c) => c.text('a'))

    inspectRoute(app, 'GET', '/a')
    inspectRoute(app, 'GET', '/a')
    getRouterName(app)

    app.get('/b', (c) => c.text('b'))

    const a = await app.request('/a')
    expect(a.status).toBe(200)
    expect(await a.text()).toBe('a')

    const b = await app.request('/b')
    expect(b.status).toBe(200)
    expect(await b.text()).toBe('b')

    // After the real build the query reports the active router.
    const after = inspectRoute(app, 'GET', '/b')
    expect(after.built).toBe(true)
    expect(after.selectedRouter).toBe('RegExpRouter')
    expect(after.handlerCount).toBe(1)
  })
})
