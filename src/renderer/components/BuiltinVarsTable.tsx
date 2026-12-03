import { BUILTIN_VARS, builtinToken } from '../builtins';
import { t } from '../i18n';

type Props = {
  /** 点击某行时的回调，参数是该行的完整写法 */
  onCopy?: (token: string) => void;
  className?: string;
};

// 内置变量清单表格：设置页与变量管理弹窗共用
export function BuiltinVarsTable({ onCopy, className }: Props) {
  const copy = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
    } catch {
      /* 剪贴板不可用时仍然回调，调用方给出提示 */
    }
    onCopy?.(token);
  };

  return (
    <div className={`builtin-table-wrap${className ? ` ${className}` : ''}`}>
      <table className="builtin-table">
        <thead>
          <tr>
            <th>{t('写法')}</th>
            <th>{t('说明')}</th>
            <th>{t('示例值')}</th>
          </tr>
        </thead>
        <tbody>
          {BUILTIN_VARS.map((item) => {
            const token = builtinToken(item);
            return (
              <tr key={`${item.name}-${item.args}`} onClick={() => void copy(token)}>
                <td>
                  <code className="builtin-token">{token}</code>
                </td>
                <td>{t(item.desc)}</td>
                <td className="builtin-example">{item.example}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
