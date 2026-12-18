/**
 * The role matrix: what each role may open, on the panel before anything is
 * chosen.
 */
import { useTranslation } from 'react-i18next'
import { ROLES } from './helpers'

export function RoleMatrix() {
  const { t } = useTranslation()
  return (
    <>
      <div className="panel-head">
        <span className="panel-title">{t('users.matrix.title')}</span>
      </div>
      <div className="panel-body">
        <p className="inline-note mb-12">
          {t('users.matrix.intro')}
        </p>
        <div className="matrix">
          {ROLES.map((name) => (
            <div key={name} className="matrix-role">
              <h3>
                {t(`shell.role.${name}`)}
                <span className={`pill-role role-${name}`}>
                  <span className="code" dir="ltr">
                    {name}
                  </span>
                </span>
              </h3>
              <p>{t(`users.matrix.${name}`)}</p>
            </div>
          ))}
        </div>
        <div className="notice mt-12">
          {t('users.matrix.note')}
        </div>
      </div>
    </>
  )
}

