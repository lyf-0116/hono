/**
 * @module
 * This module provides types definitions and variables for the routers.
 */

/**
 * Constant representing all HTTP methods in uppercase.
 */
export const METHOD_NAME_ALL = 'ALL' as const
/**
 * Constant representing all HTTP methods in lowercase.
 */
export const METHOD_NAME_ALL_LOWERCASE = 'all' as const
/**
 * Array of supported HTTP methods.
 */
export const METHODS = ['get', 'post', 'put', 'delete', 'options', 'patch', 'query'] as const
/**
 * Error message indicating that a route cannot be added because the matcher is already built.
 */
export const MESSAGE_MATCHER_IS_ALREADY_BUILT =
  'Can not add a route since the matcher is already built.'

/**
 * Interface representing a router.
 *
 * @template T - The type of the handler.
 */
export interface Router<T> {
  /**
   * The name of the router.
   */
  name: string

  /**
   * Adds a route to the router.
   *
   * @param method - The HTTP method (e.g., 'get', 'post').
   * @param path - The path for the route.
   * @param handler - The handler for the route.
   */
  add(method: string, path: string, handler: T): void

  /**
   * Matches a route based on the given method and path.
   *
   * @param method - The HTTP method (e.g., 'get', 'post').
   * @param path - The path to match.
   * @returns The result of the match.
   */
  match(method: string, path: string): Result<T>

  /**
   * Performs a read-only query for the given method and path.
   *
   * Implementations must not build the matcher, mutate registration state,
   * or release indexes as a side effect. Routers that support inspection
   * return a `RouterInspection` describing the selected router, the
   * candidates, and the handlers that would run.
   *
   * @param method - The HTTP method (e.g., 'get', 'POST').
   * @param path - The path to query.
   * @returns The non-destructive inspection result.
   */
  inspect?(method: string, path: string): RouterInspection<T>
}

/**
 * Type representing a map of parameter indices.
 */
export type ParamIndexMap = Record<string, number>
/**
 * Type representing a stash of parameters.
 */
export type ParamStash = string[]
/**
 * Type representing a map of parameters.
 */
export type Params = Record<string, string>
/**
 * Type representing the result of a route match.
 *
 * The result can be in one of two formats:
 * 1. An array of handlers with their corresponding parameter index maps, followed by a parameter stash.
 * 2. An array of handlers with their corresponding parameter maps.
 *
 * Example:
 *
 * [[handler, paramIndexMap][], paramArray]
 * ```typescript
 * [
 *   [
 *     [middlewareA, {}],                     // '*'
 *     [funcA,       {'id': 0}],              // '/user/:id/*'
 *     [funcB,       {'id': 0, 'action': 1}], // '/user/:id/:action'
 *   ],
 *   ['123', 'abc']
 * ]
 * ```
 *
 * [[handler, params][]]
 * ```typescript
 * [
 *   [
 *     [middlewareA, {}],                             // '*'
 *     [funcA,       {'id': '123'}],                  // '/user/:id/*'
 *     [funcB,       {'id': '123', 'action': 'abc'}], // '/user/:id/:action'
 *   ]
 * ]
 * ```
 */
export type Result<T> = [[T, ParamIndexMap][], ParamStash] | [[T, Params][]]

/**
 * Error class representing an unsupported path error.
 */
export class UnsupportedPathError extends Error {}

/**
 * Information about one candidate router considered by a `SmartRouter`
 * read-only inspection.
 */
export interface RouterCandidateInspection {
  /**
   * The candidate router's `name`.
   */
  name: string
  /**
   * Whether the candidate can ingest the whole pending route set without
   * throwing an `UnsupportedPathError` from `add()`.
   */
  accepts: boolean
  /**
   * Whether this is the first candidate that accepts the route set, i.e. the
   * router a real `match()` would bind to.
   */
  selected: boolean
  /**
   * The `UnsupportedPathError` message (the unsupported path) when the
   * candidate rejects the route set.
   */
  reason?: string
}

/**
 * The result of a non-destructive router query.
 *
 * Unlike calling `match()` on a `SmartRouter`, an inspection never builds the
 * matcher, never rebinds `match()`, and never clears the pending route table.
 * The selection and the matched handler chain are produced by trial runs on
 * disposable copies of the candidate routers.
 *
 * @template T - The type of the handler stored in the router.
 */
export interface RouterInspection<T> {
  /**
   * The HTTP method the query was made for (uppercased by the caller).
   */
  method: string
  /**
   * The path the query was made for.
   */
  path: string
  /**
   * Whether the router has already been built by a real `match()` call.
   * When `false`, the selection is a dry run against the pending routes.
   */
  built: boolean
  /**
   * The effective router name, identical to the name `SmartRouter.name`
   * would expose after a real match (e.g. `SmartRouter + RegExpRouter`).
   */
  name: string
  /**
   * The name of the concrete router that would (or does) handle the routes,
   * or `null` when every candidate rejects the route set.
   */
  activeName: string | null
  /**
   * Every configured candidate router and whether it can accept the route set.
   */
  candidates: RouterCandidateInspection[]
  /**
   * Whether the queried method and path matches at least one handler.
   */
  matched: boolean
  /**
   * Number of handlers in the effective match chain (`Result[0].length`).
   */
  handlerCount: number
  /**
   * The matched handler values in execution order. For Hono these are the
   * `[Handler, RouterRoute]` tuples passed to `router.add()`.
   */
  handlers: T[]
  /**
   * The raw router `Result` for the queried path, when a selection is possible.
   */
  result?: Result<T>
  /**
   * The fatal error description when no candidate can accept the route set
   * (the same condition that makes a real `match()` throw `Fatal error`).
   */
  error?: string
}
