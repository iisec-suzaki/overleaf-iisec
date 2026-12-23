# svg-preview モジュール（issue #21 Phase 1）

`.svg` ファイルを編集中の内容に追従して安全にプレビューする、左レールタブ「SVG Preview」です。

issue #21 の最小スコープとの対応:

| スコープ | 実装 |
| --- | --- |
| 1. `.svg` を選べる | 従来どおり（ファイルツリー → テキストエディターで開く） |
| 2. 安全にプレビュー | 本モジュール（編集中バッファに自動追従・読み取り専用） |
| 3. 編集できる | 従来どおり Overleaf 本体のテキストエディターで XML 編集（図形 GUI エディタは Phase 2 候補） |
| 4. 保存前に変更差分を確認 | **本 PR では未実装**。Overleaf の編集・保存は Yjs 自動同期で行われるため「保存前」境界が存在せず、保存版との差分ビューは設計が必要 |
| 5. 明示操作で同一ファイルへ保存 | **本 PR では未実装**。本体エディターの自動保存がそのまま同一ファイルへの保存になるため、明示保存ボタンの意味づけを要検討 |

- 安全性（二段構え）:
  1. DOMPurify で sanitize（`script` タグ・イベント属性を除去）
  2. 外部 URL 参照（`href` / `xlink:href` / CSS `url()`）の除去と、
     `sandbox` + CSP（`default-src 'none'`）付き iframe で描画（スクリプト実行・外部通信とも不可）

## 構成

- `frontend/js/rail/svg-preview-rail-entry.tsx` — レールタブ定義（settings.defaults.js の `railEntries` から登録）
- `frontend/js/rail/SvgPreviewPanel.tsx` — パネル本体。編集中バッファは local-llm-translation の CodeMirrorBridge 経由で取得
- `frontend/js/util/svg-preview.ts` — 純粋関数（sanitize 後処理・CSP 付き srcdoc 組み立て）
- `app/test/svg-preview.test.mjs` — 上記のテスト（Node 24 で直接実行可）

サーバー側のルート・DB は持ちません（フロントのみ）。

注: 本フェーズで左レールタブのキーは `svg-preview`（`rail-context.tsx` の `RailTabKey` に追加）。

## 今後の候補（Phase 2）

- SVG-Edit 等の図形 GUI エディタ統合（その場合は「明示保存＋差分確認」導線を設計）
- 保存版との差分ビュー（スコープ 4）は Overleaf の自動保存仕様を踏まえた別設計として切り出す
- `\includesvg` 変換の補助（LaTeX 取り込みヘルパー）
