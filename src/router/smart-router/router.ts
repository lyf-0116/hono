import type { Result, Router, RouterCandidateInspection, RouterInspection } from '../../router'
import { MESSAGE_MATCHER_IS_ALREADY_BUILT, UnsupportedPathError } from '../../router'

/**
 * Creates a disposable copy of a candidate router for a read-only trial run.
 *
 * The built-in routers (and any class-based router with a no-argument
 * constructor) get a fresh instance so replaying routes and building its
 * matcher never mutates the router owned by `SmartRouter`. Plain object
 * doubles without a usable constructor are returned as-is; such doubles are
 * stateless test substitutes and their `add()` is safe to probe.
 */
const createTrialRouter = <T>(router: Router<T>): Router<T> => {
  try {
    const TrialRouter = router.constructor as new () => Router<T>
    const trial = new TrialRouter()
    if (typeof trial.add === 'function' && typeof trial.match === 'function') {
      return trial
    }
  } catch {
    // The candidate is not constructible without arguments; fall back to it.
  }
  return router
}

interface TrialPlan<T> {
  candidates: RouterCandidateInspection[]
  selected?: Router<T>
  selectedIndex: number
}

export class SmartRouter<T> implements Router<T> {
  name: string = 'SmartRouter'
  #routers: Router<T>[] = []
  #routes?: [string, string, T][] = []

  constructor(init: { routers: Router<T>[] }) {
    this.#routers = init.routers
  }

  add(method: string, path: string, handler: T) {
    if (!this.#routes) {
      throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT)
    }

    this.#routes.push([method, path, handler])
  }

  match(method: string, path: string): Result<T> {
    if (!this.#routes) {
      throw new Error('Fatal error')
    }

    const routers = this.#routers
    const routes = this.#routes

    const len = routers.length
    let i = 0
    let res
    for (; i < len; i++) {
      const router = routers[i]
      try {
        for (let i = 0, len = routes.length; i < len; i++) {
          router.add(...routes[i])
        }
        res = router.match(method, path)
      } catch (e) {
        if (e instanceof UnsupportedPathError) {
          continue
        }
        throw e
      }

      this.match = router.match.bind(router)
      this.#routers = [router]
      this.#routes = undefined
      break
    }

    if (i === len) {
      // not found
      throw new Error('Fatal error')
    }

    // e.g. "SmartRouter + RegExpRouter"
    this.name = `SmartRouter + ${this.activeRouter.name}`

    return res as Result<T>
  }

  get activeRouter(): Router<T> {
    if (this.#routes || this.#routers.length !== 1) {
      throw new Error('No active router has been determined yet.')
    }

    return this.#routers[0]
  }

  /**
   * Resolves the name the router would expose after a real match, without
   * performing the committing match.
   *
   * The candidate selection is determined by replaying the pending routes
   * into disposable trial routers, so the pending route table is retained
   * and later `add()` calls and the real `match()` keep working.
   */
  resolveRouterName(): string {
    if (!this.#routes) {
      return this.name
    }
    const plan = this.#buildTrialPlan()
    return plan.selected ? `SmartRouter + ${this.#routers[plan.selectedIndex].name}` : this.name
  }

  /**
   * Runs a read-only query for `method` and `path`.
   *
   * Before the matcher is built this reports which candidate would be selected
   * (`name`/`activeName`/`candidates`) and the handler chain a trial match
   * produces, without binding `match`, clearing `#routes`, or releasing any
   * real router indexes. After the real build it delegates to the active
   * router, whose compiled matcher is already the serving index.
   */
  inspect(method: string, path: string): RouterInspection<T> {
    if (!this.#routes) {
      return this.#inspectBuilt(method, path)
    }

    const plan = this.#buildTrialPlan()
    const candidates = plan.candidates

    if (!plan.selected) {
      return {
        method,
        path,
        built: false,
        name: this.name,
        activeName: null,
        candidates,
        matched: false,
        handlerCount: 0,
        handlers: [],
        error: 'Fatal error',
      }
    }

    candidates[plan.selectedIndex].selected = true
    const activeName = this.#routers[plan.selectedIndex].name
    const result = plan.selected.match(method, path)
    const handlers = result[0].map(([handler]) => handler) as T[]

    return {
      method,
      path,
      built: false,
      name: `SmartRouter + ${activeName}`,
      activeName,
      candidates,
      matched: handlers.length > 0,
      handlerCount: handlers.length,
      handlers,
      result: result as Result<T>,
    }
  }

  /**
   * Alias of {@link inspect} for callers that think of the query as a lookup.
   */
  query(method: string, path: string): RouterInspection<T> {
    return this.inspect(method, path)
  }

  #inspectBuilt(method: string, path: string): RouterInspection<T> {
    const active = this.#routers[0]
    const result = active.match(method, path)
    const handlers = result[0].map(([handler]) => handler) as T[]

    return {
      method,
      path,
      built: true,
      name: this.name,
      activeName: active.name,
      candidates: [
        {
          name: active.name,
          accepts: true,
          selected: true,
        },
      ],
      matched: handlers.length > 0,
      handlerCount: handlers.length,
      handlers,
      result: result as Result<T>,
    }
  }

  #buildTrialPlan(): TrialPlan<T> {
    const routes = this.#routes!
    const candidates: RouterCandidateInspection[] = []
    const plan: TrialPlan<T> = { candidates, selectedIndex: -1 }

    for (let index = 0, len = this.#routers.length; index < len; index++) {
      const candidate = this.#routers[index]
      const trial = createTrialRouter(candidate)

      try {
        for (let i = 0, routeLen = routes.length; i < routeLen; i++) {
          trial.add(...routes[i])
        }
      } catch (e) {
        if (e instanceof UnsupportedPathError) {
          candidates.push({
            name: candidate.name,
            accepts: false,
            selected: false,
            reason: e.message,
          })
          continue
        }
        throw e
      }

      candidates.push({
        name: candidate.name,
        accepts: true,
        selected: false,
      })

      // The real match binds the first candidate that accepts the route set.
      if (plan.selectedIndex === -1) {
        plan.selectedIndex = index
        plan.selected = trial
      }
    }

    return plan
  }
}
