import { useMemo } from 'react';
import type { KeyValue } from '../types';
import { t } from '../i18n';

type Props = {
  entries: KeyValue[];
  onChange: (entries: KeyValue[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  descPlaceholder?: string;
};

const emptyEntry = (): KeyValue => ({ key: '', value: '', enabled: true, desc: '' });

/** 表格化的键值编辑器：与参数表同一套视觉，末行留空行，输入即新增 */
export function KeyValueEditor({
  entries,
  onChange,
  keyPlaceholder = t('参数名'),
  valuePlaceholder = t('参数值'),
  descPlaceholder = t('描述'),
}: Props) {
  const rows = useMemo(() => [...entries, emptyEntry()], [entries]);

  const update = (index: number, patch: Partial<KeyValue>) => {
    const next = entries.map((item, i) => (i === index ? { ...item, ...patch } : item));
    if (index === entries.length) next.push({ ...emptyEntry(), ...patch });
    onChange(next);
  };
  const remove = (index: number) => onChange(entries.filter((_, i) => i !== index));
  const copy = (item: KeyValue) => navigator.clipboard?.writeText(`${item.key}=${item.value}`);

  return (
    <div className="param-table env-kv">
      <div className="param-head">
        <span className="col-check" />
        <span>{keyPlaceholder}</span>
        <span>{valuePlaceholder}</span>
        <span className="col-desc">{t('描述')}</span>
        <span className="col-actions" />
      </div>
      {rows.map((item, index) => {
        const isNew = index === entries.length;
        return (
          <div className={`param-row ${isNew ? 'new-row' : ''}`} key={index}>
            <span className="col-check">
              <input
                type="checkbox"
                checked={item.enabled}
                onChange={(e) => update(index, { enabled: e.target.checked })}
                aria-label={t('启用该变量')}
              />
            </span>
            <span className="col-key">
              <input
                value={item.key}
                placeholder={keyPlaceholder}
                spellCheck={false}
                onChange={(e) => update(index, { key: e.target.value })}
              />
            </span>
            <span className="col-value">
              <span className="type-tag">string</span>
              <input
                className="env-value-input"
                value={item.value}
                placeholder={valuePlaceholder}
                spellCheck={false}
                onChange={(e) => update(index, { value: e.target.value })}
              />
            </span>
            <span className="col-desc">
              <input
                value={item.desc || ''}
                placeholder={descPlaceholder}
                onChange={(e) => update(index, { desc: e.target.value })}
              />
            </span>
            <span className="col-actions">
              {!isNew && (
                <>
                  <button className="row-icon" data-tip={t('复制变量')} onClick={() => copy(item)}>
                    ⧉
                  </button>
                  <button className="row-icon" data-tip={t('删除变量')} onClick={() => remove(index)}>
                    ×
                  </button>
                </>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}
