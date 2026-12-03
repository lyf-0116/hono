import type { Result, Router } from '../../router'
import { UnsupportedPathError } from '../../router'
import { runTest } from '../common.case.test'
import { RegExpRouter } from '../reg-exp-router'
import { TrieRouter } from '../trie-router'
import { SmartRouter } from './router'

describe('SmartRouter', () => {
  runTest({
    newRouter: () =>
      new SmartRouter({
        routers: [new RegExpRouter(), new TrieRouter()],
      }),
  })
})

describe('SmartRouter.inspect() read-only query', () => {
  it('reports the selected router, candidates, and matched handlers without building', () => {
    const router = new SmartRouter<string>({
      routers: [new RegExpRouter<string>(), new TrieRouter<string>()],
    })
    router.add('GET', '/foo', 'foo-1')
    router.add('GET', '/foo', 'foo-2')

    const inspection = router.inspect('GET', '/foo')

    expect(inspection.built).toBe(false)
    expect(inspection.name).toBe('SmartRouter + RegExpRouter')
    expect(inspection.activeName).toBe('RegExpRouter')
    expect(inspection.matched).toBe(true)
    expect(inspection.handlerCount).toBe(2)
    expect(inspection.handlers).toEqual(['foo-1', 'foo-2'])
    expect(inspection.candidates).toEqual([
      { name: 'RegExpRouter', accepts: true, selected: true },
      { name: 'TrieRouter', accepts: true, selected: false },
    ])

    // The query must not commit the build: the public name stays default and
    // the active router is still undetermined.
    expect(router.name).toBe('SmartRouter')
    expect(() => router.activeRouter).toThrow('No active router has been determined yet.')

    // New routes can still be registered and a real match works afterwards.
    router.add('GET', '/later', 'later')
    const result = router.match('GET', '/later')
    expect(result[0].map(([handler]) => handler)).toEqual(['later'])
    expect(router.name).toBe('SmartRouter + RegExpRouter')
  })

  it('does not accumulate handlers across repeated dry runs', () => {
    const router = new SmartRouter<string>({
      routers: [new RegExpRouter<string>(), new TrieRouter<string>()],
    })
    router.add('GET', '/foo', 'foo')

    router.inspect('GET', '/foo')
    const second = router.inspect('GET', '/foo')
    expect(second.handlers).toEqual(['foo'])
    expect(second.handlerCount).toBe(1)

    const result = router.match('GET', '/foo')
    expect(result[0].map(([handler]) => handler)).toEqual(['foo'])
  })

  it('selects TrieRouter when RegExpRouter rejects a path at add()', () => {
    const router = new SmartRouter<string>({
      routers: [new RegExpRouter<string>(), new TrieRouter<string>()],
    })
    router.add('GET', '/files/:name{.*}', 'file')

    const inspection = router.inspect('GET', '/files/a/b')

    expect(inspection.name).toBe('SmartRouter + TrieRouter')
    expect(inspection.activeName).toBe('TrieRouter')
    expect(inspection.matched).toBe(true)
    expect(inspection.handlerCount).toBe(1)
    expect(inspection.handlers).toEqual(['file'])
    expect(inspection.candidates[0]).toMatchObject({
      name: 'RegExpRouter',
      accepts: false,
      selected: false,
    })
    expect(inspection.candidates[0].reason).toContain('/files/:name{.*}')
    expect(inspection.candidates[1]).toEqual({
      name: 'TrieRouter',
      accepts: true,
      selected: true,
    })

    // The dry run did not bind the router; the real match still falls back.
    const result = router.match('GET', '/files/a/b')
    expect(result[0].map(([handler]) => handler)).toEqual(['file'])
    expect(router.name).toBe('SmartRouter + TrieRouter')
  })

  it('reports a fatal plan when every candidate rejects the route set', () => {
    const router = new SmartRouter<string>({
      routers: [new RegExpRouter<string>()],
    })
    router.add('GET', '/files/:name{.*}', 'file')

    const inspection = router.inspect('GET', '/files/a/b')

    expect(inspection.activeName).toBeNull()
    expect(inspection.name).toBe('SmartRouter')
    expect(inspection.matched).toBe(false)
    expect(inspection.handlerCount).toBe(0)
    expect(inspection.handlers).toEqual([])
    expect(inspection.error).toBe('Fatal error')
    expect(inspection.candidates).toHaveLength(1)
    expect(inspection.candidates[0].accepts).toBe(false)
  })

  it('works with plain router doubles and reports their selection', () => {
    const rejecter: Router<string> = {
      name: 'Rejecter',
      add: (_method, path) => {
        throw new UnsupportedPathError(path)
      },
      match: (): Result<string> => {
        throw new Error('Rejecter must not match')
      },
    }
    const accepter: Router<string> = {
      name: 'Accepter',
      add: () => {},
      match: (): Result<string> => [[['ok', {}]], []] as Result<string>,
    }
    const router = new SmartRouter<string>({ routers: [rejecter, accepter] })
    router.add('GET', '/x', 'h')

    const inspection = router.query('GET', '/x')

    expect(inspection.candidates).toEqual([
      { name: 'Rejecter', accepts: false, selected: false, reason: '/x' },
      { name: 'Accepter', accepts: true, selected: true },
    ])
    expect(inspection.name).toBe('SmartRouter + Accepter')
    expect(inspection.handlers).toEqual(['ok'])
    expect(router.name).toBe('SmartRouter')
  })

  it('delegates to the active router after a real build', () => {
    const router = new SmartRouter<string>({
      routers: [new RegExpRouter<string>(), new TrieRouter<string>()],
    })
    router.add('GET', '/built', 'built-handler')
    router.match('GET', '/built')

    const inspection = router.inspect('GET', '/built')

    expect(inspection.built).toBe(true)
    expect(inspection.name).toBe('SmartRouter + RegExpRouter')
    expect(inspection.activeName).toBe('RegExpRouter')
    expect(inspection.handlers).toEqual(['built-handler'])
    expect(inspection.candidates).toEqual([{ name: 'RegExpRouter', accepts: true, selected: true }])

    expect(router.resolveRouterName()).toBe('SmartRouter + RegExpRouter')
  })

  it('resolveRouterName() matches the name a real match would choose', () => {
    const regexpApp = new SmartRouter<string>({
      routers: [new RegExpRouter<string>(), new TrieRouter<string>()],
    })
    regexpApp.add('GET', '/simple', 'a')
    expect(regexpApp.resolveRouterName()).toBe('SmartRouter + RegExpRouter')
    expect(regexpApp.name).toBe('SmartRouter')

    const trieApp = new SmartRouter<string>({
      routers: [new RegExpRouter<string>(), new TrieRouter<string>()],
    })
    trieApp.add('GET', '/files/:name{.*}', 'b')
    expect(trieApp.resolveRouterName()).toBe('SmartRouter + TrieRouter')
    expect(trieApp.name).toBe('SmartRouter')
  })
})
