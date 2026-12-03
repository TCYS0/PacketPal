import { CONFIG_ID } from '../tabModel';
import type { Environment } from '../types';
import { t } from '../i18n';

type Props = {
  environments: Environment[];
  /** 当前选中的环境 id；空字符串或 CONFIG_ID 都表示「全局」 */
  activeEnvId: string;
  activeEnvName: string;
  /** 全局变量条数，显示在「全局」那一行的右侧 */
  configCount: number;
  open: boolean;
  onToggle: () => void;
  onSelect: (environmentId: string) => void;
  onManage: () => void;
};

/** 顶栏的环境变量集选择器：选中项带圆点，菜单里「全局」始终在最上面 */
export function EnvPicker({
  environments,
  activeEnvId,
  activeEnvName,
  configCount,
  open,
  onToggle,
  onSelect,
  onManage,
}: Props) {
  const globalActive = activeEnvId === '' || activeEnvId === CONFIG_ID;

  return (
    <div className={`env-picker${open ? ' open' : ''}`}>
      <button className="env-trigger" onClick={onToggle} data-tip={t('选择环境变量集；全局变量始终生效')}>
        <span className="env-trigger-dot" />
        <span className="env-trigger-name">{activeEnvName}</span>
      </button>
      {open && (
        <div className="env-menu">
          <div className="env-menu-title">{t('环境变量集')}</div>
          <button
            className={`env-option${globalActive ? ' active' : ''}`}
            data-tip={t('全局变量不依赖环境，选了环境也会叠加生效')}
            onClick={() => onSelect(CONFIG_ID)}
          >
            <span className="env-option-check">{globalActive ? '✓' : ''}</span>
            <span className="env-option-name">{t('全局')}</span>
            <span className="env-option-count">{configCount}</span>
          </button>
          <div className="env-menu-divider" />
          {environments.map((environment) => (
            <button
              key={environment.id}
              className={`env-option${activeEnvId === environment.id ? ' active' : ''}`}
              onClick={() => onSelect(environment.id)}
            >
              <span className="env-option-check">{activeEnvId === environment.id ? '✓' : ''}</span> {environment.name}
            </button>
          ))}
          <div className="env-menu-divider" />
          <button className="env-option manage" onClick={onManage}>
            {t('⚙ 管理环境…')}
          </button>
        </div>
      )}
    </div>
  );
}
