import { useState, type ReactNode } from 'react';
import { t } from '../i18n';

type ModalProps = {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  xl?: boolean;
  className?: string;
};

export function Modal({ title, children, onClose, wide = false, xl = false, className = '' }: ModalProps) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className={`modal${wide ? ' wide' : ''}${xl ? ' xl' : ''}${className ? ` ${className}` : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <strong>{title}</strong>
          <button className="icon-btn" onClick={onClose}>
            ×
          </button>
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
  onConfirm: (value: string) => void;
  onCancel: () => void;
};

export function PromptDialog({
  title,
  label,
  defaultValue = '',
  placeholder,
  confirmText = t('确定'),
  onConfirm,
  onCancel,
}: PromptDialogProps) {
  const [value, setValue] = useState(defaultValue);
  const submit = () => {
    const next = value.trim();
    if (next) onConfirm(next);
  };
  return (
    <Modal title={title} onClose={onCancel}>
      {label && <label className="field-label">{label}</label>}
      <input
        className="field-input"
        value={value}
        autoFocus
        placeholder={placeholder}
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
