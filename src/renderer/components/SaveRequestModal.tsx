import { useState } from 'react';
import { Modal } from './Modal';
import { Select, type SelectOption } from './Select';
import { t } from '../i18n';

type Props = {
  name: string;
  collectionId: string;
  options: SelectOption[];
  onNameChange: (name: string) => void;
  onCollectionChange: (collectionId: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
};

/** 保存请求：填名称 + 选目标集合（集合按层级缩进展示） */
export function SaveRequestModal({
  name,
  collectionId,
  options,
  onNameChange,
  onCollectionChange,
  onCancel,
  onConfirm,
}: Props) {
  return (
    <Modal title={t('保存请求')} onClose={onCancel}>
      <label className="field-label">{t('请求名称')}</label>
      <input className="field-input" value={name} onChange={(event) => onNameChange(event.target.value)} autoFocus />
      <label className="field-label">{t('目标集合')}</label>
      <Select
        block
        value={collectionId}
        options={options}
        placeholder={t('请选择集合')}
        onChange={onCollectionChange}
      />
      <div className="modal-actions">
        <button className="ghost-btn" onClick={onCancel}>
          {t('取消')}
        </button>
        <button className="primary-btn" onClick={onConfirm}>
          {t('保存')}
        </button>
      </div>
    </Modal>
  );
}

type CreateCollectionProps = {
  onCreate: (name: string) => void;
  onCancel: () => void;
};

/** 新建集合：只有名称一个字段，回车即创建 */
export function CreateCollectionModal({ onCreate, onCancel }: CreateCollectionProps) {
  const [name, setName] = useState('');

  return (
    <Modal title={t('新建集合')} onClose={onCancel}>
      <label className="field-label">{t('集合名称')}</label>
      <input
        className="field-input"
        value={name}
        autoFocus
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onCreate(name);
        }}
      />
      <div className="modal-actions">
        <button className="ghost-btn" onClick={onCancel}>
          {t('取消')}
        </button>
        <button className="primary-btn" onClick={() => onCreate(name)} disabled={!name.trim()}>
          {t('创建')}
        </button>
      </div>
    </Modal>
  );
}
