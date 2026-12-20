# Sketch.js

A small, zero-dependency template engine for the browser. Inspired by [Smarty PHP templates](https://www.smarty.net/) and [TrimPath JS Templates](https://code.google.com/archive/p/trimpath/wikis/JavaScriptTemplates.wiki).

Sketch.js speaks exactly the same language as the Sketch engine in [LiteView](https://github.com/oldmoe/liteview), the C template engine on the Ruby side. The same template file renders the same HTML on the server and in the browser, so a page can be rendered by the server for crawlers and first loads, and by the browser for navigation inside a session, from one set of templates. See [Parity with LiteView](#parity-with-liteview).

Sketch can be used standalone or as the rendering engine of [Flow.js](https://github.com/oldmoe/flow.js).

---

## Versioning & release file

Current version: `0.9.0` (stored in `VERSION` and exposed as `Sketch.version`).

Run `./release.sh` to build `dist/sketch-<version>.js` with a version + commit header banner for safe vendoring into other repos.

---

## Quick start

```html
<script src="sketch.js"></script>
<script>
  document.body.innerHTML = Sketch.render(`<h1>Hello, {{ name }}!</h1>`, { name: 'World' });
</script>
```

---

## Output

| Tag | Meaning |
|---|---|
| `{{ expr }}` | the value, HTML-escaped (`& < > " '`) |
| `{{{ expr }}}` | the value, not escaped |

`null`, `undefined`, a missing key and a missing path all print nothing. `true` and `false` print as words. A number with no fraction prints without one (`2.0` prints `2`).

A `{` preceded by `$` is not a tag: `${x}` prints as written. Anything that looks like a tag but is not one (`{foo}`, `{eval}`) is plain text.

> Never use `{{{ }}}` with user-supplied input. It bypasses escaping.

---

## Expressions

Expressions are parsed by Sketch, not run by the JavaScript engine. A template can only read the data it is given.

| Kind | Forms |
|---|---|
| Literals | `12`, `1.5`, `'text'`, `"text"`, `true`, `false`, `null` (also `nil`, `undefined`) |
| Paths | `a.b.c`, `a[0]`, `a['key']`, `a[k]` |
| Length | `.length` or `.size` on a string (characters), array or object |
| Arithmetic | `+ - * / %`, unary `-`; `+` joins strings |
| Comparison | `== != < <= > >=` (`===` and `!==` are read as `==` and `!=`) |
| Logic | `&& \|\| !`, and `a ? b : c` |
| Filters | `value \| name`, `value \| name:arg1:arg2`, chained; inside parentheses `(x \| f).prop` |

`&&` and `||` return one of their operands, so `{{ name || 'guest' }}` works.

**Truthiness.** `null`, `undefined`, `false`, `0`, `NaN` and the empty string are false. Everything else, including an empty array or object, is true. Test emptiness with `list.length`.

**Missing data.** A missing key, a path through `null` or through a scalar, and an index out of range all give `null`. Nothing throws.

**Types.** `==` compares numbers with numbers, strings with strings, and arrays and objects by content. `1 == '1'` is false. `<` and `>` order two numbers or two strings (by code point) and are false for anything else. Arithmetic on a non-number gives `NaN`; `null` counts as `0`.

Method calls and function calls (`a.toUpperCase()`, `f(x)`) are a compile error. There is no inline JavaScript and no `eval` block — expressions are parsed, never handed to the JavaScript engine.

### System values

System values start with `$`; if the data defines the same key, the data wins.

| Name | Value |
|---|---|
| `$now` | Unix timestamp (seconds) when the render began. Override `Sketch.clock` to control it in tests. |
| `$template` | The template name passed in `options.template`. |

---

## Filters

`{{ value | name }}` or `{{ value | name:arg1:arg2 }}`. Arguments are expressions. Filters chain left to right. An unknown filter is a compile error.

| Filter | Result |
|---|---|
| `upper`, `lower` | case change |
| `capitalize` | first character upper-cased |
| `trim` | whitespace stripped at both ends |
| `length` | characters of a string, elements of an array, entries of an object; `0` for anything else |
| `default:x` | `x` (or `""`) when the value is `null` or `""` |
| `json` or `json:n` | JSON, indented by `n` spaces (default 2, `0` for compact, at most 16). The result is still escaped by `{{ }}`; use `{{{ }}}` to emit it raw into a script block |
| `round:n` | fixed decimals, `n` from 0 to 20 (default 0) |
| `currency:symbol:decimals:locale` | grouped number with symbol, for example `$1.234.567,89` for locale `de-DE`. Defaults: `€`, 2 decimals, `de-DE`. Separators follow the language: `fr`, `de-CH`, the dot-grouping languages (`de es it nl pt tr id da el ro hr sl is`) and the space-grouping languages (`ru pl cs sv nb no fi uk bg sk hu lt lv et`); anything else uses `,` and `.` |
| `numunits` | `1.23K`, `4.50M`, `2.00B` above a thousand; the plain number below |
| `date:format` | a Date, a `YYYY-MM-DD[ T]HH:mm:ss` string, or a number of **milliseconds** since the epoch |
| `unixdate:format` | a number of **seconds** since the epoch |
| `iso8601`, `iso8601ms` | `2023-11-14T22:13:20Z`, from seconds or from milliseconds |
| `nonascii` | `true` if a string has a non-ASCII character |
| `contains:s` | `true` if the string contains `s` |

Date format tokens: `YYYY YY MM DD HH mm ss`. Anything else in the format is copied as is. The default is `YYYY-MM-DD`. Numbers are shown in the browser's local time zone. An unreadable date prints `[invalid date: ...]`; a non-numeric value given to `round`, `currency` or `numunits` prints `[invalid number: ...]`.

`round`, `currency` and `numunits` round the way Ruby's `printf` does, so `{{ 2.675 | round:2 }}` is `2.68` here and in LiteView.

### Custom filters

```javascript
Sketch.registerFilter('slugify', (value, ...args) =>
  String(value).toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]/g, ''));
// {{ title | slugify }}
```

The function gets the value and the filter's arguments. Register filters before compiling the templates that use them. The name must match `\w+`.

---

## Conditionals

```html
{if user}
  Hello {{ user.name }}
{elseif guest}
  Hello guest
{else}
  Please sign in
{/if}
```

---

## Loops

```html
{foreach messages as m}
  {{ m_i }}: {{ m.body }}
{forelse}
  Nothing here
{/foreach}

{forin counts as key}
  {{ key }} = {{ counts[key] }}
{/forin}
```

- `foreach` walks an array, `forin` walks the keys of an object.
- Inside the loop, `m_i` is the zero-based index (the loop variable plus `_i`).
- The `forelse` part runs when the collection is empty or missing.
- A value of the wrong type prints `[Sketch error: foreach expects an array, got Hash for: ...]`.

---

## Includes

```
{include key:sidebar}
{include path:messages/message}
```

- `key:` includes a template registered with `Sketch.registerTemplate`.
- `path:` includes the template at `Sketch.templateURLPrefix + name + Sketch.templateURLSuffix` (defaults `/templates/` and `.tpl.html`), fetched on demand. A name may not be empty, start with `/`, or contain `..`.
- Includes are resolved when the template is compiled and their text is inlined. They share the including template's data and its loop variables, so a partial inside `{foreach m ...}` can use `m`.
- A template that includes itself, directly or through others, prints an error instead of looping.

A `path:` template is fetched over HTTP, so it must be loaded before a synchronous `render` or `compile` can use it. `renderAsync`, `compileAsync` and `prefetch` do that. Each template is its own request and is cached by the browser like any other file; only the templates a page actually uses are fetched, when it first needs them.

---

## Layouts

A layout is a template with `{yield}` where the page goes:

```javascript
Sketch.render('hi {{ n }}', { n: 1 }, { layout: '<main>{yield}</main>' });
// "<main>hi 1</main>"
```

The page is rendered first and its output goes in at `{yield}` unescaped. The layout sees the same data as the page.

---

## API

| Call | Does |
|---|---|
| `Sketch.render(template, scope, { layout })` | compile and render, returns a string |
| `Sketch.compile(template)` | returns `(scope, { layout }) => string` for rendering the same template many times |
| `Sketch.renderAsync(template, scope, { layout })` | loads every `path:` include reachable from the template (and layout), then renders; returns a `Promise<string>` |
| `Sketch.compileAsync(template, layout)` | the same, returning a synchronous render function |
| `Sketch.prefetch(name)`, `Sketch.prefetchAll(...names)` | fetch `path:` templates ahead of time |
| `Sketch.registerTemplate(name, str)` | a template for `{include key:name}` |
| `Sketch.registerFilter(name, fn)` | a custom filter |
| `Sketch.constant(name, value)` | a name that resolves to `value` in every template compiled afterwards, before the data does |
| `Sketch.escape(str)` | escape `& < > " '` |
| `Sketch.preserve(html, selector?)`, `Sketch.restore(html)` | used by Flow.js to protect nested inline templates from an outer render |

Compiled templates are cached by their source text.

| Property | Default | Description |
|---|---|---|
| `Sketch.templateURLPrefix` | `'/templates/'` | prefix for `path:` fetches |
| `Sketch.templateURLSuffix` | `'.tpl.html'` | suffix for `path:` fetches |

### Scope

The scope is an object; its own properties are the template's variables. An array at the root is available as `items`. A loop variable hides a data key of the same name.

---

## Errors

A bad template or bad data never throws. The error is printed in the output where the problem is:

- `[Sketch error: unknown filter 'xyz']`
- `[Sketch error: method calls are not supported: .upper(...)]`
- `[Sketch error: unexpected '?']`
- `[Sketch error: foreach expects an array, got String for: name]`
- `[Sketch error: circular include detected: key:a]`
- `[Sketch error: unclosed block: if]`
- `[Sketch error: else without a matching open tag]`

Only a template that is not a string, larger than 4 MB, or nested more than 100 blocks deep throws. Expressions are limited to 16 KB, 100 levels and 16 filter arguments.

---

## Parity with LiteView

The language, the value rules, the filters and the error messages are the same as LiteView's. The only difference in messages is the name: `[Sketch error: ...]` here and `[LiteView error: ...]` there.

`test/corpus.json` holds 387 templates with data and the output LiteView gives. It is checked from both sides:

```
TZ=UTC node test/run.js                    # Sketch.js against the corpus
TZ=UTC ruby ../liteview/test/parity.rb     # LiteView against the corpus, and against this Sketch.js in Node
TZ=UTC ruby test/gen_corpus.rb             # regenerate the corpus from LiteView
```

Known differences, all because JavaScript has one number type and JSON data carries no more type information than JavaScript has:

- A float with no fraction (`5.0`) is a plain `5` here. It shows only where Ruby prints the difference: in `json` output (`5.0`), in a loop error's class name (`Float` or `Integer`), and in arrays or objects printed directly.
- Integers above 2^53 lose precision.
- A hash printed directly (`{{ obj }}`) uses `{"key" => value}`. LiteView prints `{key: value}` for a hash with symbol keys. Print the fields instead.
- `path:` includes are fetched, so they need `renderAsync`, `compileAsync` or `prefetch`, and a failed fetch has its own message.
- `Sketch.constant` has the same output as LiteView's constants but does not fold or unroll.

---

## Coming from older Sketch.js

This version removes the parts that made Sketch a different language from LiteView:

- `{eval}` is gone. It prints as text. Compute values in your data or with filters.
- Expressions are no longer JavaScript: no method calls, no `new`, no `Date`, no arrow functions, no assignments.
- `{include dom:...}` and `{include url:...}` are gone. Use `{include key:...}` and `{include path:...}` (the old `url:`).
- The extra `$` and `$ctx` variables are gone.
- Filter arguments are expressions (`currency:'$':2:'en-US'`), not quoted strings.
- Errors are not logged to the console.

---

## Complete example

```javascript
const template = `
  <h1>{{ store.name | upper }}</h1>
  <p>{{ store.tagline | default:'Your online store' }}</p>

  {if user}
    <p>Welcome back, {{ user.name | capitalize }}!</p>
  {else}
    <a href="/login">Sign in</a>
  {/if}

  <h2>In Stock ({{ inStock.length }})</h2>
  {foreach inStock as p}
    <div class="card">
      <strong>{{ p.name }}</strong>
      <span>{{ p.price | currency:'$':2:'en-US' }}</span>
      {if p_i == 0}<span class="new">New!</span>{/if}
    </div>
  {forelse}
    <p>All products sold out.</p>
  {/foreach}

  {if outOfStock.length > 0}
    <p>{{ outOfStock.length }} items currently unavailable.</p>
  {/if}
`;

const products = [
  { name: 'Widget', price: 9.99, stock: 10 },
  { name: 'Gadget', price: 49.99, stock: 0 },
  { name: 'Doohickey', price: 4.49, stock: 3 },
];

const html = Sketch.render(template, {
  store: { name: 'my shop', tagline: 'Great prices.' },
  user: { name: 'alice' },
  inStock: products.filter(p => p.stock > 0),
  outOfStock: products.filter(p => p.stock == 0),
});
```
