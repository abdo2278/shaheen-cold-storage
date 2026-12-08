/**
 * One logger for the whole process (plan section 4.1: pino, JSON to a file).
 *
 * Every log line carries the request id, because Fastify passes its child
 * logger to handlers and the auth/audit code logs through it.
 *
 * pino-pretty is used only outside production, so the terminal stays readable
 * while developing. Production writes JSON, which is what a log file wants.
 */
import pino, { type LoggerOptions } from 'pino'
import { env } from './env.js'

/**
 * The settings, kept separate from the instance.
 *
 * Fastify builds its own child loggers from these options, which keeps the
 * type of `app.log` as Fastify's own logger type. Handing Fastify a ready-made
 * pino instance instead makes TypeScript carry pino's exact logger type through
 * every plugin and route signature, and the two disagree in this version.
 */
export const loggerOptions: LoggerOptions = {
  level: env.LOG_LEVEL,
  transport:
    env.isProduction || env.isTest
      ? undefined
      : {
          target: 'pino-pretty',
          options: {
            translateTime: 'SYS:HH:MM:ss',
            ignore: 'pid,hostname',
          },
        },
}

/** For the few places that log outside a request (startup, shutdown). */
export const logger = pino(loggerOptions)
