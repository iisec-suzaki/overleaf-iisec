# source-color モジュール（issue #33）

TeX ソース側を書き換えて、verbatim／lstlisting ブロック内のソースコードへ
構文要素別の `\textcolor` コマンドを付与する機能です。
操作 UI は左レールの「ソースコード配色」タブ（SVG Preview の直下）に置きます。

## 区分（issue #33 option B: 再定義）

| 区分 | 対象 | 判定ルール |
| --- | --- | --- |
| keyword | 予約語・キーワード | 言語別のキーワード集合 |
| type | 型名 | 言語別の組み込み型＋`new` 直後／`class`・`struct`・`enum`・`interface`・`trait`・`type`・`record` 宣言直後の識別子 |
| function | 関数定義・呼び出し | 直後に `(` が続く識別子、`function`/`def`/`fn`/`func` 直後、Rust の `macro!`、JS/TS の arrow function 束縛（`const add = (...) =>`） |
| string | 文字列・正規表現 | 引用符文字列、Rust char literal、Python triple-quote（docstring 含む）、JS/TS の template/regex literal。template 内補間は全体を string 扱い |
| number | 数値 | 16/2/8進・小数・指数・`_`区切り、言語別サフィックス（`100L` / `1u8` / `100n` / `1j` 等） |
| constant | 真偽値・定数 | `true` / `false` / `null` / `None` / `nil` / `undefined` / `NaN` / `Infinity` 等 |
| comment | コメント | 言語別の行コメント、ブロックコメント（Rust はネスト対応）。Python docstring は string 色 |

### 明示した境界ルール

- 関数色は「直後に `(` がある識別子」「関数定義キーワード直後」「JS/TS arrow 束縛」「Rust macro」に限定。矢印関数の変数束縛や C の関数ポインタ変数、任意の識別子は関数色にしない。
- JS/TS の `new Foo()` や `class Foo` の `Foo` は type 色。利用者定義型の一般的な参照は識別子色（未着色）。
- 型と定数の重複（`null`/`undefined`/`None` 等）は constant を優先。
- 正規表現リテラルは string 色。JS/TS のテンプレート補間 `${...}` は内側を再帰解析せず、文字列全体を string 色にする。
- Rust の `'a` ライフタイムは文字リテラルではなく識別子/予約語として処理（`'static` は keyword）。

## アプローチ

- 左レール「ソースコード配色」パネルの「既存ソースコードブロックに適用」
  ボタンが、現在開いている `.tex` の既存ブロックを書き換える。
- `verbatim` 系は `lstlisting` に変換し、`lstlisting` は既存の
  `[language=...]` 引数を保持する。変換時は元環境を
  `% source-color: orig-env=<environment>` の直前行に記録し、「色を消す」で
  `verbatim` 等へ戻せるようにする。
- `\usepackage{listings}` と `\usepackage{xcolor}` は **永続追加**。適用時に
  プリアンブルに無ければ追加し、以後の再適用・色消しでは触らない（重複追加も
  削除もしない）。元から存在する場合はそのまま。
- `\lstset{escapeinside...}` / `\lstset{keywordstyle...}` の追加分は
  `% source-color: preamble-begin` 〜 `preamble-end` のコメントで囲み、
  色を消すときにこの設定行とマーカーだけを削除する。
- 「色を消す（追加分を削除）」は色コマンドを剥がして生ソースへ戻し、記録した
  元環境を復元する。`\usepackage` 行は保持する。
- 各トークンは listings の escape マーカーで囲み、
  `(*@\textcolor[HTML]{色}{トークン}@*)` を挿入する。
- 再適用は既存の escape コマンドを剥がして再色付けするため、コマンドが
  入れ子・増加しない。設定変更時は同じ箇所の色だけを更新する。既存プリ
  アンブル行は重複追加しない。色を消す操作は冪等で、追加分が無ければ
  変更なしを表示する。
- プリアンブルへ `listings`、`xcolor`、`escapeinside={(*@}{@*)}`、
  listings 既定スタイルを無効化する `lstset` を追加する。
- 特殊文字（`% # $ _ & { } \ ^ ~`）は TeX テキストモード用マクロへエスケープする。
- 色付けは PDF 出力でも有効になる。

## issue #33 との対応

| 要件 | 実装 |
| --- | --- |
| 対応パッケージ・環境（verbatim / listings） | `verbatim`, `verbatim*`, `Verbatim`, `boxedverbatim`, `lstlisting` を検出・変換 |
| プログラミング言語の指定・自動判定 | レールパネルの言語選択、`lstlisting` の `language=…`（優先）、内容からの自動判定 |
| 構文要素に応じた自動色付け | keyword（紫）、type（青）、function（黄土色）、string（橙）、number（金）、constant（赤薔薇）、comment（緑） |
| 構文要素ごとの配色変更 | レールパネルの各カテゴリ色入力（7区分） |
| 配色テーマの一括適用 | 標準／パステル／高コントラスト／暖色テーマで全カテゴリを一括置換 |
| 既存ソースコードブロックへの適用 | 現在の .tex を書き換える明示ボタン。既存ブロックは自動検出 |

## 構成

- `index.mjs` — サーバー側モジュール登録（ルート・DBは持たない）
- `frontend/js/util/source-color.ts` — 環境検出・言語判定・トークン分類・TeX 書き換え・色設定
- `frontend/js/rail/source-color-rail-entry.tsx` — 左レールタブ定義
- `frontend/js/rail/SourceColorPanel.tsx` — パネル本体＋適用ボタン
- `app/test/source-color.test.mjs` — 純粋関数・TeX書き換えの Node 24 テスト

## 登録箇所

- `services/web/config/settings.defaults.js`
  - `railEntries`（SVG Preview の直後に登録）
  - `moduleImportSequence`
- `services/web/frontend/js/features/ide-react/context/rail-context.tsx`
  - `RailTabKey` に `source-color` を追加

Settings modal の Editor タブには置きません。
