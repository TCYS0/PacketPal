import { useEffect, useState, type ReactNode } from 'react';
import { t } from '../i18n';

type ModalProps = {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  xl?: boolean;
  className?: string;
  /** 为 true 时点击遮罩/右上角 × 不关闭，只能由按钮显式关闭 */
  persistent?: boolean;
};

export function Modal({
  title,
  children,
  onClose,
  wide = false,
  xl = false,
  className = '',
  persistent = false,
}: ModalProps) {
  useEffect(() => {
    if (persistent) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // 内部输入框/下拉若已处理 Esc（preventDefault），不要再关弹窗
      if (event.key === 'Escape' && !event.defaultPrevented) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [persistent, onClose]);
  return (
    <div className="modal-backdrop" onClick={persistent ? undefined : onClose}>
      <div
        className={`modal${wide ? ' wide' : ''}${xl ? ' xl' : ''}${className ? ` ${className}` : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <strong>{title}</strong>
          {!persistent && (
            <button className="icon-btn" onClick={onClose} aria-label={t('关闭')}>
              ×
            </button>
          )}
        </div>
        <div className="modal-content">{children}</div>
      </div>
    </div>
  );
}

type PromptDialogProps = {
  title: string;
  label?: string;
  defaultValue?: string;
  placeholder?: string;
  confirmText?: string;
  /** 预填值自动全选，打开即可直接输入替换 */
  selectAll?: boolean;
  /** 只能通过取消/确认按钮关闭 */
  persistent?: boolean;
  onConfirm: (value: string) => void;
  onCancel: () => void;
};

export function PromptDialog({
  title,
  label,
  defaultValue = '',
  placeholder,
  confirmText = t('确定'),
  selectAll = false,
  persistent = false,
  onConfirm,
  onCancel,
}: PromptDialogProps) {
  const [value, setValue] = useState(defaultValue);
  const submit = () => {
    const next = value.trim();
    if (next) onConfirm(next);
  };
  return (
    <Modal title={title} onClose={onCancel} persistent={persistent}>
      {label && <label className="field-label">{label}</label>}
      <input
        className="field-input"
        value={value}
        autoFocus
        placeholder={placeholder}
        onFocus={(e) => {
          if (selectAll) e.currentTarget.select();
        }}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
        }}
      />
      <div className="modal-actions">
        <button className="ghost-btn" onClick={onCancel}>
          {t('取消')}
        </button>
        <button className="primary-btn" onClick={submit} disabled={!value.trim()}>
          {confirmText}
        </button>
      </div>
    </Modal>
  );
}

type ConfirmDialogProps = {
  title: string;
  message: ReactNode;
  confirmText?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({ title, message, confirmText = t('删除'), onConfirm, onCancel }: ConfirmDialogProps) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="modal-message">{message}</p>
      <div className="modal-actions">
        <button className="ghost-btn" onClick={onCancel}>
          {t('取消')}
        </button>
        <button className="primary-btn danger" onClick={onConfirm}>
          {confirmText}
        </button>
      </div>
    </Modal>
  );
}
