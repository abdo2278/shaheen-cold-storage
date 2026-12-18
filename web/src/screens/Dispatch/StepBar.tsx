/**
 * Where he is in the withdrawal: "خطوة ٢ من ٤", with the four steps named.
 *
 * The screen is four steps long and a storekeeper walks it with a glove on, so
 * the one thing that must never be a guess is whether he is at the start or the
 * end. The bar is one line of text plus four marks, and it says the same thing on
 * every step.
 */
import { useTranslation } from 'react-i18next'

export type DispatchStep = 1 | 2 | 3 | 4

export function StepBar({ step }: { step: DispatchStep }) {
  const { t } = useTranslation()
  const steps = [t('dispatch.stepItem'), t('dispatch.stepChamber'), t('dispatch.stepBatch'), t('dispatch.stepForm')]
  return (
    <div className="dispatch-steps">
      <p className="dispatch-step-count">{t('dispatch.stepOf', { step, total: steps.length })}</p>
      <ol className="dispatch-step-list">
        {steps.map((label, index) => {
          const number = index + 1
          const state = number < step ? 'is-done' : number === step ? 'is-now' : ''
          return (
            <li key={label} className={state === '' ? 'dispatch-step' : `dispatch-step ${state}`}>
              <span className="dispatch-step-no num">{number}</span>
              <span className="dispatch-step-name">{label}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
