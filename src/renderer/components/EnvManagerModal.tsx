import { BUILTIN_VARS } from '../builtins';
import { CONFIG_ID } from '../tabModel';
import type { Environment, KeyValue } from '../types';
import { BuiltinVarsTable } from './BuiltinVarsTable';
import { KeyValueEditor } from './KeyValueEditor';
import { Modal } from './Modal';
import { t } from '../i18n';

type Props = {
  environments: Environment[];
  /** 左侧选中「全局」时为 undefined */
  activeEnv?: Environment;
  activeEnvId: string;
  /** 左侧面板选中的是变量列表还是内置变量清单 */
  tab: 'vars' | 'builtins';
  configVariables: KeyValue[];
  configCount: number;
  onClose: () => void;
  onSelectConfig: () => void;
  onSelectBuiltins: () => void;
  onSelectEnvironment: (environmentId: string) => void;
  /** 编辑中的全局变量（尚未落盘） */
  onDraftConfigVariables: (entries: KeyValue[]) => void;
  onSaveConfigVariables: () => void;
  /** 编辑中的环境变量（尚未落盘） */
  onDraftEnvironment: (environment: Environment) => void;
  onSaveEnvironment: (environment: Environment) => void;
  onCreateEnvironment: () => void;
  onDeleteEnvironment: (environment: Environment) => void;
  onToast: (message: string) => void;
};

const countFilled = (entries: KeyValue[]) => entries.filter((item) => item.key.trim() || item.value.trim()).length;

/** 变量管理弹窗：左侧选变量集，右侧编辑；内置变量是只读清单 */
export function EnvManagerModal({
  environments,
  activeEnv,
  activeEnvId,
  tab,
  configVariables,
  configCount,
  onClose,
  onSelectConfig,
  onSelectBuiltins,
  onSelectEnvironment,
  onDraftConfigVariables,
  onSaveConfigVariables,
  onDraftEnvironment,
  onSaveEnvironment,
  onCreateEnvironment,
  onDeleteEnvironment,
  onToast,
}: Props) {
  const globalActive = activeEnvId === '' || activeEnvId === CONFIG_ID;

  return (
    <Modal title={t('变量管理')} onClose={onClose} xl className="env-modal">
      <div className="env-manager">
        <div className="env-list">
          <button
            className={tab === 'vars' && globalActive ? 'env-item merged active' : 'env-item merged'}
            data-tip={t('全局变量：不依赖环境，选了环境也会叠加生效')}
            onClick={onSelectConfig}
          >
            <span className="env-name">{t('全局')}</span>
            <span className="env-item-count">{configCount}</span>
          </button>
          <button
            className={tab === 'builtins' ? 'env-item merged builtin active' : 'env-item merged builtin'}
            data-tip={t('内置变量：发送时自动生成，无需保存')}
            onClick={onSelectBuiltins}
          >
            <span className="env-name">{t('内置变量')}</span>
            <span className="env-item-count">{BUILTIN_VARS.length}</span>
          </button>
          <div className="env-list-divider" />
          {environments.map((environment) => (
            <button
              key={environment.id}
              className={tab === 'vars' && environment.id === activeEnvId ? 'env-item active' : 'env-item'}
              data-tip={environment.name}
              onClick={() => onSelectEnvironment(environment.id)}
            >
              <span className="env-name">{environment.name}</span>
              <span
                className="env-delete"
                onClick={(event) => {
                  event.stopPropagation();
                  onDeleteEnvironment(environment);
                }}
              >
                ×
              </span>
            </button>
          ))}
          <button className="ghost-btn" onClick={onCreateEnvironment}>
            {t('＋ 新建环境')}
          </button>
        </div>

        <div className="env-detail">
          {tab === 'builtins' ? (
            <>
              <p className="env-hint">
                {t('内置变量在发送时自动生成，写法')} <code>{t('${$变量名}')}</code>
                {t('，例如')} <code>{'${$uuid}'}</code>、<code>{'${$randomInt(6)}'}</code>
                {t('；同一次请求内同名变量取值一致，无需保存。')}
              </p>
              <BuiltinVarsTable className="in-modal" onCopy={(token) => onToast(t`已复制 ${token}`)} />
              <div className="env-detail-footer">
                <span className="env-count">
                  {t('共')} {BUILTIN_VARS.length} {t('个内置变量 · 点击任意一行复制写法')}
                </span>
              </div>
            </>
          ) : !activeEnv ? (
            <>
              <p className="env-hint">
                {t('全局变量不依赖环境：在请求中用')} <code>{t('${变量名}')}</code>{' '}
                {t('引用，选任何一个环境都会叠加生效；与环境变量同名时，以环境的值为准。')}
              </p>
              <KeyValueEditor
                entries={configVariables}
                onChange={onDraftConfigVariables}
                keyPlaceholder={t('参数名')}
                valuePlaceholder={t('参数值')}
              />
              <div className="env-detail-footer">
                <span className="env-count">
                  {t('共')} {countFilled(configVariables)} {t('个变量')}
                </span>
                <button className="primary-btn" onClick={onSaveConfigVariables}>
                  {t('保存全局')}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="env-hint">
                {t('在请求中用')} <code>{t('${变量名}')}</code> {t('引用变量，例如')} <code>{'${CRM_HOST}'}</code>
                {t('；输入')} <code>{'${'}</code> {t('会自动提示已有变量。')}
              </p>
              <KeyValueEditor
                entries={activeEnv.variables}
                onChange={(variables) => onDraftEnvironment({ ...activeEnv, variables })}
                keyPlaceholder={t('参数名')}
                valuePlaceholder={t('参数值')}
              />
              <div className="env-detail-footer">
                <span className="env-count">
                  {t('共')} {countFilled(activeEnv.variables)} {t('个变量')}
                </span>
                <button className="primary-btn" onClick={() => onSaveEnvironment(activeEnv)}>
                  {t('保存环境')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
