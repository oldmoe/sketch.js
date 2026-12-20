# Regenerates test/corpus.json: templates and data, with LiteView's output as the expected result.
#   ruby test/gen_corpus.rb      (needs liteview built; run with TZ=UTC)
$LOAD_PATH.unshift File.expand_path("../../liteview/lib", __dir__)
require "liteview"
require "json"

CASES = []
def tc(tpl, data = {}, templates: {}, layout: nil) = CASES << { tpl: tpl, data: data, templates: templates, layout: layout }

d = { "n" => nil, "z" => 0, "f" => 1.5, "i" => 7, "s" => "héllo", "e" => "", "t" => true, "fl" => false,
      "a" => [1, 2, 3], "ea" => [], "h" => { "k" => "v", "length" => 9, "x" => nil }, "eh" => {}, "ns" => "  12 ", "neg" => -3.7,
      "big" => 1234567.891, "u" => 1_700_000_000, "ms" => 1_700_000_000_123, "ds" => "2023-11-14 22:13:20", "ds2" => "2023-11-14",
      "str" => "a<b>&\"'", "tags" => %w[a b], "m" => [[1, [2]], { "q" => 1 }], "emoji" => "😀x", "low" => 0.00001, "hi" => 1.5e20,
      "sm" => 0.1, "int15" => 1_000_000_000_000_000 }
# nil paths, indexing, size
tc "{{ n.a.b }}|{{ z.a }}|{{ s.a }}|{{ t.a }}|{{ a.x }}|{{ h.k.k }}", d
tc "{{ a.size }}|{{ s.size }}|{{ h.size }}|{{ h.length }}|{{ eh.size }}|{{ n.size }}|{{ emoji.length }}|{{ emoji | length }}", d
tc "{{ a[0] }}|{{ a[5] }}|{{ a[-1] }}|{{ a[1.5] }}|{{ h['k'] }}|{{ h['length'] }}|{{ h[s] }}|{{ s[0] }}|{{ n[0] }}|{{ h[0] }}", d
tc "{{ a[i] }}|{{ a[z] }}|{{ m[0][1][0] }}|{{ m[1].q }}", d
# equality and relational
%w[== != === !==].each { |op| tc "{{ n #{op} n }}|{{ n #{op} fl }}|{{ z #{op} fl }}|{{ i #{op} 7 }}|{{ i #{op} '7' }}|{{ s #{op} 'héllo' }}|{{ t #{op} 1 }}|{{ e #{op} n }}|{{ a #{op} a }}|{{ h #{op} h }}|{{ f #{op} 1.5 }}", d }
tc "{{ n < 1 }}|{{ 1 < n }}|{{ 'a' < 1 }}|{{ s > 'a' }}|{{ emoji < s }}|{{ 'b' >= 'a' }}|{{ a < a }}|{{ t < 2 }}|{{ z <= 0 }}|{{ neg < 0 }}", d
tc "{{ '\u{FF5E}' < '😀' }}|{{ '😀' < '\u{FF5E}' }}", d
# arithmetic
tc "{{ n + 1 }}|{{ 1 + n }}|{{ n + n }}|{{ t + 1 }}|{{ s + 1 }}|{{ 1 + s }}|{{ s + n }}|{{ a + 1 }}|{{ i - n }}|{{ i * z }}|{{ i / z }}|{{ z / z }}|{{ i % z }}|{{ f % 1 }}", d
tc "{{ ns * 2 }}|{{ '3' * 2 }}|{{ -n }}|{{ -s }}|{{ -t }}|{{ - - i }}|{{ -neg }}|{{ 7 % -3 }}|{{ -7 % 3 }}|{{ 7.5 % 2 }}", d
tc "{{ 0.1 + 0.2 }}|{{ 1 / 3 }}|{{ 2 / 3 * 3 }}|{{ 1e3 }}|{{ low }}|{{ hi }}|{{ sm }}|{{ int15 }}|{{ 100 / 3 }}|{{ 1000000 * 1000000 * 1000 }}", d
tc "{{ t }}|{{ fl }}|{{ n }}|{{ e }}|{{ a }}|{{ ea }}", d
# logic
tc "{{ n || 'd' }}|{{ z || 'd' }}|{{ e || 'd' }}|{{ a || 'd' }}|{{ ea || 'd' }}|{{ t && i }}|{{ z && i }}|{{ n && i }}|{{ fl || n }}|{{ !n }}|{{ !a }}|{{ !ea }}|{{ !!z }}", d
tc "{{ i > 5 ? 'big' : 'small' }}|{{ n ? 1 : 2 }}|{{ z ? 1 : e ? 2 : 3 }}|{{ t ? n : 3 }}", d
tc "{{ a.length > 1 && s ? 'y' : 'n' }}|{{ (i > 1) == t }}|{{ 1 + 2 * 3 - 4 / 2 }}|{{ (1 + 2) * (3 - 4) }}", d
# truthiness in if
tc "{if n}A{/if}{if z}B{/if}{if f}C{/if}{if e}D{/if}{if ea}E{/if}{if eh}F{/if}{if h}G{/if}{if t}H{/if}{if fl}I{/if}", d
# filters
tc "{{ s | upper }}|{{ emoji | upper }}|{{ n | upper }}|{{ i | upper }}|{{ 'ß' | upper }}|{{ ns | trim }}|{{ n | trim }}|{{ s | capitalize }}|{{ 'élan' | capitalize }}|{{ e | capitalize }}|{{ emoji | capitalize }}", d
tc "{{ a | length }}|{{ h | length }}|{{ n | length }}|{{ i | length }}|{{ emoji | length }}", d
tc "{{ n | default:'x' }}|{{ e | default:'x' }}|{{ z | default:'x' }}|{{ fl | default:'x' }}|{{ n | default }}|{{ n | default:n }}|{{ n | default:i }}|{{ n | default:h.k }}", d
tc "{{ f | round }}|{{ f | round:0 }}|{{ 2.5 | round }}|{{ 0.5 | round }}|{{ 1.5 | round }}|{{ 0.125 | round:2 }}|{{ 0.375 | round:2 }}|{{ 2.675 | round:2 }}|{{ neg | round }}|{{ -2.5 | round }}|{{ big | round:1 }}|{{ i | round:3 }}", d
tc "{{ ns | round }}|{{ n | round:2 }}|{{ t | round }}|{{ fl | round }}|{{ e | round }}|{{ s | round }}|{{ a | round }}|{{ f | round:i }}|{{ f | round:25 }}|{{ f | round:-1 }}|{{ f | round:'2' }}|{{ f | round:n }}|{{ 1e21 | round }}|{{ 1e20 | round:2 }}", d
tc "{{ big | currency }}|{{ big | currency:'$' }}|{{ big | currency:'$':0 }}|{{ big | currency:'$':2:'en-US' }}|{{ neg | currency:'':1:'fr-FR' }}|{{ big | currency:'kr':2:'sv' }}|{{ big | currency:'CHF':2:'de-CH' }}|{{ big | currency:'':2:'ru' }}|{{ n | currency }}|{{ s | currency }}|{{ 999.995 | currency:'$':2:'en' }}|{{ 0.125 | currency:'$':2:'en' }}", d
tc "{{ 12 | numunits }}|{{ 999 | numunits }}|{{ 1000 | numunits }}|{{ 1234 | numunits }}|{{ 1_500_000 | numunits }}|{{ 2.5e9 | numunits }}|{{ -5000 | numunits }}|{{ n | numunits }}|{{ s | numunits }}|{{ 0.5 | numunits }}|{{ 1005 | numunits }}", d
tc "{{ ms | date }}|{{ ms | date:'DD/MM/YYYY HH:mm:ss' }}|{{ u | unixdate:'YYYY-MM-DD HH:mm' }}|{{ ds | date:'YYYY/MM/DD HH:mm:ss' }}|{{ ds2 | date:'DD.MM.YY' }}|{{ ds | unixdate }}|{{ s | date }}|{{ n | date }}|{{ e | date }}|{{ a | date }}|{{ ms | date:'' }}|{{ ms | date:n }}|{{ ms | date:'M D YYYYY' }}", d
tc "{{ u | iso8601 }}|{{ ms | iso8601ms }}|{{ ms | iso8601 }}|{{ u | iso8601ms }}|{{ n | iso8601 }}|{{ s | iso8601 }}|{{ -1 | iso8601 }}|{{ 253402300800 | iso8601 }}|{{ 253402300799 | iso8601 }}|{{ '1700000000' | iso8601 }}|{{ 1.9 | iso8601 }}|{{ -0.5 | iso8601 }}", d
tc "{{ s | nonascii }}|{{ 'abc' | nonascii }}|{{ n | nonascii }}|{{ i | nonascii }}|{{ emoji | nonascii }}|{{ e | nonascii }}", d
tc "{{ s | contains:'ll' }}|{{ s | contains:'x' }}|{{ s | contains:'' }}|{{ s | contains }}|{{ i | contains:7 }}|{{ n | contains:'a' }}|{{ s | contains:'é' }}|{{ a | contains:'1' }}", d
tc "{{{ h | json }}}|{{{ a | json:0 }}}|{{{ a | json:4 }}}|{{{ n | json }}}|{{{ s | json }}}|{{{ ea | json }}}|{{{ eh | json:3 }}}|{{{ m | json:1 }}}|{{{ h | json:99 }}}|{{{ i | json:n }}}", d
tc "{{ str | json:0 }}|{{ str }}|{{{ str }}}|{{ str | upper }}", d
tc "{{ s | upper | lower | capitalize }}|{{ (s | upper) + '!' }}|{{ (s | length) + 1 }}|{{ (a | length) > 2 ? 'y' : 'n' }}|{{ i > 1 ? s : e | upper }}", d
# filter edge syntax
tc "{{ s | upper:1:2:3 }}|{{ i | round:1 + 1 }}|{{ n | default:-1 }}|{{ n | default: 'q' }}", d
tc "{{ s | }}|{{ | upper }}|{{ s | 1 }}|{{ s | upper: }}|{{ s | nope:1 }}", d
tc "{{ s | upper:" + (1..17).map { "1" }.join(":") + " }}", d
# syntax errors
tc "{{ }}|{{ 1 + }}|{{ (1 }}|{{ 1 ) }}|{{ a. }}|{{ a.1 }}|{{ a[ }}|{{ a[0 }}|{{ s.upcase() }}|{{ f(1) }}|{{ a.b(1) }}|{{ 'x }}|{{ # }}|{{ 1 ? 2 }}|{{ 1 2 }}|{{ @x }}", d
tc "{{ 1 +* 2 }}|{{ !}}|{{ - }}|{{ a b }}|{{ true.x }}|{{ \"q\".length }}|{{ 'ab'.size }}|{{ 12.5.x }}|{{ ;x }}", d
tc "x{if}y{/if}{if i >}z{/if}{foreach}{foreach a}{foreach a as}{forin h as 1x}", d
tc "{{ " + "(" * 101 + "1" + ")" * 101 + " }}", d
# loops
tc "{foreach a as x}{{ x }}{{ x_i }}{/foreach}|{foreach n as x}X{forelse}none{/foreach}|{foreach ea as x}X{forelse}none{/foreach}", d
tc "{foreach i as x}X{/foreach}|{foreach s as x}X{/foreach}|{foreach h as x}X{/foreach}|{foreach t as x}X{/foreach}|{foreach f as x}X{/foreach}", d
tc "{forin h as k}{{ k }}={{ h[k] }}({{ k_i }});{/forin}|{forin n as k}X{forelse}none{/forin}|{forin eh as k}X{forelse}none{/forin}", d
tc "{forin a as k}X{/forin}|{forin s as k}X{/forin}|{forin i as k}X{/forin}", d
tc "{foreach m as r}{if r.q}Q{else}[{foreach r as c}{{ c }}{/foreach}]{/if}{/foreach}", d
tc "{foreach a as x}{foreach a as y}{{ x }}{{ y }}{{ x_i }}{{ y_i }} {/foreach}{/foreach}", d
tc "{foreach a as i}{{ i }}{{ i_i }}{/foreach}{{ i }}", d
tc "{foreach a as x}{foreach x as y}.{forelse}e{/foreach}{/foreach}", d
tc "{foreach a as x}{{ x_i + 1 }}{{ x_i == 0 ? 'first' : '' }}{/foreach}", d
# structure errors
tc "{else}{elseif x}{/if}{forelse}{/foreach}{/forin}", d
tc "{if t}A", d
tc "{if t}A{else}B", d
tc "{foreach a as x}{{ x }}", d
tc "{forin h as k}{{ k }}", d
tc "{foreach a as x}{else}{/foreach}", d
tc "{if t}{/foreach}{/if}{foreach a as x}{/if}{/foreach}", d
tc "{if t}A{else}B{elseif t}C{/if}", d
tc "{if t}A{else}B{else}C{/if}", d
tc "{if t}A{elseif t}B{elseif fl}C{else}D{/if}{if fl}A{elseif fl}B{else}D{/if}", d
tc "{foreach a as x}A{forelse}B{forelse}C{/foreach}", d
# literals / text
tc "a{b}c {foo bar} {/nothing} {eval}x{/eval} ${i} {{{ i }}} {{ '{{' }} {x:y}", d
tc "{eval}\n  const q = 1;\n{/eval}{{ q }}", d
tc "{ if t }A{/if}{if  t }B{/if}{if\tt}C{/if}", d
tc "{IF t}A{/IF}{If t}", d
tc "{{i}}{{ i}}{{i }}{{{i}}}", d
tc "{{ \"a\\nb\" }}|{{ 'a\\tb' }}|{{ 'it\\'s' }}|{{ 'q\\\\' }}|{{ '\\x' }}|{{ '' }}", d
tc "{{ 'é' }}|{{ \"😀\" }}|{{ 'a' + 'é' }}", d
tc "{{ true }}|{{ false }}|{{ null }}|{{ nil }}|{{ undefined }}|{{ true && false }}|{{ true + 1 }}|{{ nil + 1 }}", d
tc "{{ i }}{{ z }}{{ f }}{{ neg }}{{ 3.0 }}{{ 2.50 }}{{ 007 }}{{ 1.5.length }}", d
tc "{{ __proto__ }}|{{ constructor }}|{{ toString }}|{{ h.constructor }}|{{ h.__proto__ }}|{{ a.map }}|{{ s.constructor }}|{{ hasOwnProperty }}", d
# scope names
tc "{{ if }}|{{ class }}|{{ function }}|{{ new }}|{{ x_y }}|{{ $x }}|{{ $ }}|{{ $ctx }}", { "if" => 1, "class" => 2, "function" => 3, "new" => 4, "x_y" => 5, "$x" => 6, "$" => 7, "$ctx" => 8 }
tc "{{ foo-bar }}|{{ a b }}", { "foo-bar" => 1 }
tc "{{ a }}|{{ b }}", { "a" => 1 }
tc "{{ items.length }}|{{ items[0] }}", d
tc "{{ x }}", nil
# includes and layout
tc "{include key:a}|{include key:b}|{include key:nope}|{include nope}|{include foo:x}|{include path:}|{include key:}", d, templates: { "a" => "[{{ i }}]", "b" => "<{include key:a}>" }
tc "{include key:loop}", d, templates: { "loop" => "x{include key:loop}" }
tc "{include key:p}{include key:q}", d, templates: { "p" => "{include key:q}", "q" => "{include key:p}" }
tc "{foreach a as x}{include key:row}{/foreach}", d, templates: { "row" => "<{{ x }}:{{ x_i }}>" }
tc "{include key:open}x{/if}", d, templates: { "open" => "{if t}never closed" }
tc "{include key:bad}", d, templates: { "bad" => "{{ 1 + }} {{ i }}" }
tc "{include path:../x}|{include path:/x}|{include path:a/../b}", d
tc "{{ i }}", d, layout: "<h1>{yield}</h1>{{ s }}"
tc "{{ i }}", d, layout: "{yield}{yield}"
tc "{yield}", d
tc "<b>{{ str }}</b>", d, layout: "{{{ i }}}{yield}"
tc "{{ items.length }}", [1, 2, 3]
tc "{{ h.k }}", nil


# Rounding and formatting sweep: ties, near-ties and many-digit values, as Ruby's printf rounds them.
srand 7
300.times do
  x = [rand * 1000, rand(1..99999) / 10.0**rand(0..6), rand(-1000..1000) + rand(0..999) / 1000.0, rand(0..200) / 8.0 + 0.0625, rand * 10**rand(-5..14)].sample
  n = rand(0..8)
  tc "{{ x | round:#{n} }}|{{ x | currency:'$':#{n}:'en' }}|{{ x | numunits }}", { "x" => x }
end

abort "run with TZ=UTC" unless ENV["TZ"] == "UTC"
LiteView.instance_variable_set(:@templates, {})
out = CASES.map do |c|
  c[:templates].each { |k, v| LiteView.register_template(k, v) }
  c.merge(expected: LiteView.render(c[:tpl], c[:data], layout: c[:layout]))
end
File.write(File.expand_path("corpus.json", __dir__), JSON.pretty_generate(out) + "\n")
puts "wrote #{out.size} cases"
