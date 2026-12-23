/**
 * SVG プレビューの安全化ユーティリティです（issue #21 Phase 1）。
 *
 * SVG は XML であり、script タグ・イベント属性（onload 等）・外部 URL 参照
 * （http:, https:, // 相対, data: なし）を媒体に任意スクリプト実行や外部通信が
 * 可能です。Overleaf の SVG プレビューは未解決の課題であり（overleaf#1458）、
 * ここでは以下の二段構えで安全化します。
 *
 *   1. DOMPurify で sanitize（スクリプト・イベント属性の除去。UI 側で実施）
 *   2. 残った外部参照（href / xlink:href / CSS url()）の除去と、
 *      sandbox + CSP（default-src 'none'）付き srcdoc での描画
 *
 * ここでは純粋関数（CSP 付き srcdoc 組み立て・外部参照除去）だけを置き、
 * DOMPurify 呼び出しはブラウザ側コンポーネントで行います（テスト可能性の担保）。
 */

/** SVG を描画する iframe の srcdoc です。CSP により外部読み込みを一切許可しません。 */
export function buildPreviewSrcdoc(sanitizedSvg: string): string {
    return `<!doctype html>
<html>
<head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>html,body{margin:0;padding:0;height:100%}body{display:flex;align-items:center;justify-content:center;background:#fff}svg{max-width:100%;max-height:100vh;height:auto}</style>
</head>
<body>${sanitizedSvg}</body>
</html>`
}

/**
 * DOMPurify 後も残り得る「外部リソース参照」を除去します。
 * href / xlink:href の外部値と、CSS の url(http...)・url(//...) を無効化します。
 * （data: URL とインラインスタイルは残します。図の自己完結性は保ちたいため）
 */
export function stripExternalReferences(svg: string): string {
    return svg
        // href / xlink:href の外部 URL 参照を丸ごと除去。
        .replace(/\s(?:xlink:)?href\s*=\s*"(?:https?:|\/\/|ftp:)[^"]*"/gi, '')
        .replace(/\s(?:xlink:)?href\s*=\s*'(?:https?:|\/\/|ftp:)[^']*'/gi, '')
        // CSS url() の外部参照（画像・フォント・import）を除去。
        .replace(/url\(\s*["']?(?:https?:|\/\/)[^)]*\)/gi, 'url("")')
        // <script>/<foreignObject>/<use> の外部参照を防御的に除去。
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
        .replace(/<use\b[^>]*?(?:xlink:)?href=["'](?:https?:|\/\/)[^"']+["'][^>]*>/gi, '')
}

/** ファイルパスが SVG かどうか（プレビュー可否の判定）。 */
export function isSvgPath(path: string | undefined | null): boolean {
    return typeof path === 'string' && /\.svg$/i.test(path)
}
