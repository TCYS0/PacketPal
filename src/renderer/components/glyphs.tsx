/**
 * 侧栏用到的自绘图标。
 *
 * 统一用 currentColor 描边，尺寸固定 15×15，跟随主题色变化，不依赖图标库。
 */

/** 集合图标：文件夹的折叠/展开两种形态，展开时露出前置开口 */
export function FolderGlyph({ open }: { open: boolean }) {
  if (open) {
    return (
      <svg className="folder-glyph open" width="15" height="15" viewBox="0 0 16 16" aria-hidden>
        <path
          d="M1.7 4.3c0-.7.56-1.3 1.3-1.3h2.7l1.4 1.6h5.9c.7 0 1.3.6 1.3 1.3v1.2H1.7V4.3Z"
          fill="currentColor"
          opacity="0.22"
        />
        <path
          d="M1.7 4.3c0-.7.56-1.3 1.3-1.3h2.7l1.4 1.6h5.9c.7 0 1.3.6 1.3 1.3v1.2H1.7V4.3Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <path
          d="M2.9 6.9h11.2c.76 0 1.3.74 1.06 1.47l-1.1 3.2c-.16.5-.62.83-1.15.83H3.3c-.86 0-1.55-.7-1.55-1.55V6.9H2.9Z"
          fill="currentColor"
          opacity="0.3"
        />
        <path
          d="M2.9 6.9h11.2c.76 0 1.3.74 1.06 1.47l-1.1 3.2c-.16.5-.62.83-1.15.83H3.3c-.86 0-1.55-.7-1.55-1.55V6.9H2.9Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg className="folder-glyph" width="15" height="15" viewBox="0 0 16 16" aria-hidden>
      <path
        d="M1.7 4.3c0-.7.56-1.3 1.3-1.3h2.7l1.4 1.6h5.9c.7 0 1.3.6 1.3 1.3v6c0 .72-.58 1.3-1.3 1.3H3c-.72 0-1.3-.58-1.3-1.3v-7.6Z"
        fill="currentColor"
        opacity="0.16"
      />
      <path
        d="M1.7 4.3c0-.7.56-1.3 1.3-1.3h2.7l1.4 1.6h5.9c.7 0 1.3.6 1.3 1.3v6c0 .72-.58 1.3-1.3 1.3H3c-.72 0-1.3-.58-1.3-1.3v-7.6Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 定位当前标签页的请求：准星图标 */
export function LocateGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
      <circle cx="8" cy="8" r="3.1" />
      <circle cx="8" cy="8" r="0.8" fill="currentColor" stroke="none" />
      <path d="M8 1.5v2.1M8 12.4v2.1M1.5 8h2.1M12.4 8h2.1" strokeLinecap="round" />
    </svg>
  );
}

/** 折叠区标题的展开箭头：默认朝右，展开时旋转朝下（由 CSS 过渡） */
export function CaretGlyph({ open }: { open: boolean }) {
  return (
    <svg
      className={`caret-glyph${open ? ' open' : ''}`}
      width="12"
      height="12"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M6 3.5 10.5 8 6 12.5" />
    </svg>
  );
}

/** 一键展开全部集合：上下双箭头指向外侧 */
export function ExpandAllGlyph() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3.7 5.8 8 2 12.3 5.8" />
      <path d="M3.7 10.2 8 14 12.3 10.2" />
    </svg>
  );
}

/** 一键收起全部集合：上下双箭头指向内侧 */
export function CollapseAllGlyph() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3.7 2 8 5.8 12.3 2" />
      <path d="M3.7 14 8 10.2 12.3 14" />
    </svg>
  );
}

/** 新建请求：文件 + 加号 */
export function NewRequestGlyph() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3.9 1.9h4.4l3.8 3.7v8.5H3.9z" />
      <path d="M8.2 1.9v3.8h3.9" />
      <path d="M8 8.1v3.4M6.3 9.8h3.4" strokeLinecap="round" />
    </svg>
  );
}

/** 导入导出：一上一下两个箭头 */
export function TransferGlyph() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M5.4 2.2v11.6M5.4 2.2 3.1 4.5M5.4 2.2 7.7 4.5" />
      <path d="M10.6 13.8V2.2M10.6 13.8 8.3 11.5M10.6 13.8 12.9 11.5" />
      <path d="M1.8 8h12.4" strokeWidth="0.9" opacity="0.45" />
    </svg>
  );
}

/** 新建集合：文件夹 + 加号 */
export function NewCollectionGlyph() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M1.9 4.4c0-.6.5-1.1 1.1-1.1h2.3l1.2 1.4h5.5c.6 0 1.1.5 1.1 1.1v6.4c0 .6-.5 1.1-1.1 1.1H3c-.6 0-1.1-.5-1.1-1.1z" />
      <path d="M8 7.2v3.6M6.2 9h3.6" strokeLinecap="round" />
    </svg>
  );
}
