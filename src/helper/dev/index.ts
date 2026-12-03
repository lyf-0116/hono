/**
 * @module
 * Dev Helper for Hono.
 */

import type { Hono } from '../../hono'
import type { RouterCandidateInspection, RouterInspection } from '../../router'
import type { Env, RouterRoute } from '../../types'
import { getColorEnabled } from '../../utils/color'
import { findTargetHandler, isMiddleware } from '../../utils/handler'

interface ShowRoutesOptions {
  verbose?: boolean
  colorize?: boolean
}

export interface RouteData {
  path: string
  method: string
  name: string
  isMiddleware: boolean
}

/**
 * One handler record in the effective match chain reported by
 * {@link inspectRoute}. `method`/`path` are the provenance of the
 * `RouterRoute` that carried the handler (which may be an `ALL /*`
 * middleware or a parameterized pattern that contributed to the match).
 */
export interface RouteHandlerInfo {
  name: string
  isMiddleware: boolean
  method: string
  path: string
}

/**
 * The merged registration ledger for a single exact `method` + `path` key.
 *
 * Every handler attachment pushed to `hono.routes` is one row, so `count`
 * is the number of stacked handler records on that key. `repeated` marks a
 * key that carries more than one record, which is the audit signal for a
 * repeated registration / stacked-handler bucket that the old one-line
 * `showRoutes` header collapsed.
 */
export interface RouteRegistrationGroup {
  method: string
  path: string
  count: number
  repeated: boolean
  routes: RouteData[]
}

/**
 * The result of the read-only {@link inspectRoute} query.
 */
export interface RouteQueryResult {
  method: string
  path: string
  /** Effective router name, resolved without a committing match. */
  routerName: string
  /** Whether the router has already been built by a real request/match. */
  built: boolean
  /** The concrete router that would / does handle the route set. */
  selectedRouter: string | null
  /** Every candidate router and whether it can accept the route set. */
  candidates: RouterCandidateInspection[]
  /** Whether the queried path matches any handler. */
  matched: boolean
  /** Number of handlers that would actually execute for the queried path. */
  handlerCount: number
  /** The effective execution chain in order, with handler names. */
  handlers: RouteHandlerInfo[]
  /** The merged ledger group for the exact queried method + path. */
  group: RouteRegistrationGroup | null
  /** Every merged method + path group in the app's registration ledger. */
  groups: RouteRegistrationGroup[]
  /** Present when no candidate router can accept the route set. */
  error?: string
}

interface QueryableRouter {
  name: string
  resolveRouterName?: () => string
  inspect?: (method: string, path: string) => RouterInspection<[Function, RouterRoute]>
}

const handlerName = (handler: Function): string => {
  return handler.name || (isMiddleware(handler) ? '[middleware]' : '[handler]')
}

const toRouteData = (route: RouterRoute): RouteData => {
  const targetHandler = findTargetHandler(route.handler as Function)
  return {
    path: route.path,
    method: route.method,
    name: handlerName(targetHandler),
    isMiddleware: isMiddleware(targetHandler),
  }
}

export const inspectRoutes = <E extends Env>(hono: Hono<E>): RouteData[] => {
  return hono.routes.map((route: RouterRoute) => toRouteData(route))
}

/**
 * Merges the flat registration ledger (`hono.routes`) into `method` + `path`
 * groups. Unlike the one-line `showRoutes` header, each group keeps every
 * handler row and reports `count`/`repeated`, so duplicate registrations and
 * stacked handlers stay distinguishable.
 */
export const groupRoutes = <E extends Env>(hono: Hono<E>): RouteRegistrationGroup[] => {
  const groups = new Map<string, RouteRegistrationGroup>()

  for (const route of hono.routes) {
    const key = `${route.method}-${route.path}`
    let group = groups.get(key)
    if (!group) {
      group = {
        method: route.method,
        path: route.path,
        count: 0,
        repeated: false,
        routes: [],
      }
      groups.set(key, group)
    }
    group.count += 1
    group.routes.push(toRouteData(route))
  }

  for (const group of groups.values()) {
    group.repeated = group.count > 1
  }

  return [...groups.values()]
}

/**
 * Answers, with a single read-only query, which router would be selected for
 * `method` + `path`, which candidates exist, and how many handlers would run.
 *
 * The query never triggers the destructive SmartRouter build: the router name
 * and the match chain are resolved through non-committing trial runs, so the
 * app keeps accepting new routes afterwards.
 */
export const inspectRoute = <E extends Env>(
  hono: Hono<E>,
  method: string,
  path: string
): RouteQueryResult => {
  const queryMethod = method.toUpperCase()
  const groups = groupRoutes(hono)
  const group = groups.find((item) => item.method === queryMethod && item.path === path) ?? null
  const router = hono.router as unknown as QueryableRouter

  if (typeof router.inspect === 'function') {
    const inspection = router.inspect(queryMethod, path)
    const handlers: RouteHandlerInfo[] = inspection.handlers.map((entry) => {
      const [handler, route] = entry
      const targetHandler = findTargetHandler(handler)
      return {
        name: handlerName(targetHandler),
        isMiddleware: isMiddleware(targetHandler),
        method: route?.method ?? queryMethod,
        path: route?.path ?? path,
      }
    })

    return {
      method: queryMethod,
      path,
      routerName: inspection.name,
      built: inspection.built,
      selectedRouter: inspection.activeName,
      candidates: inspection.candidates,
      matched: inspection.matched,
      handlerCount: inspection.handlerCount,
      handlers,
      group,
      groups,
      error: inspection.error,
    }
  }

  const ledgerHandlers: RouteHandlerInfo[] = (group?.routes ?? []).map((routeData) => ({
    name: routeData.name,
    isMiddleware: routeData.isMiddleware,
    method: routeData.method,
    path: routeData.path,
  }))

  return {
    method: queryMethod,
    path,
    routerName: router.name,
    built: false,
    selectedRouter: null,
    candidates: [{ name: router.name, accepts: true, selected: true }],
    matched: group !== null,
    handlerCount: ledgerHandlers.length,
    handlers: ledgerHandlers,
    group,
    groups,
  }
}

/**
 * Alias of {@link inspectRoute}.
 */
export const queryRoute = inspectRoute

export const showRoutes = <E extends Env>(hono: Hono<E>, opts?: ShowRoutesOptions): void => {
  const colorEnabled = opts?.colorize ?? getColorEnabled()
  const routeData: Record<string, RouteData[]> = {}
  let maxMethodLength = 0
  let maxPathLength = 0

  inspectRoutes(hono)
    .filter(({ isMiddleware }) => opts?.verbose || !isMiddleware)
    .map((route) => {
      const key = `${route.method}-${route.path}`
      ;(routeData[key] ||= []).push(route)
      if (routeData[key].length > 1) {
        return
      }
      maxMethodLength = Math.max(maxMethodLength, route.method.length)
      maxPathLength = Math.max(maxPathLength, route.path.length)
      return { method: route.method, path: route.path, routes: routeData[key] }
    })
    .forEach((data) => {
      if (!data) {
        return
      }
      const { method, path, routes } = data

      const methodStr = colorEnabled ? `\x1b[32m${method}\x1b[0m` : method
      console.log(`${methodStr} ${' '.repeat(maxMethodLength - method.length)} ${path}`)

      if (!opts?.verbose) {
        return
      }

      routes.forEach(({ name }) => {
        console.log(`${' '.repeat(maxMethodLength + 3)} ${name}`)
      })
    })
}

export const getRouterName = <E extends Env>(app: Hono<E>): string => {
  const router = app.router as unknown as QueryableRouter

  // SmartRouter resolves the would-be active router through a read-only dry
  // run, so logging the name never builds the matcher or freezes registration.
  if (typeof router.resolveRouterName === 'function') {
    return router.resolveRouterName()
  }

  if (typeof router.inspect === 'function') {
    return router.inspect('GET', '/').name
  }

  // A concrete router passed directly has a static name; no match is needed.
  return router.name
}
