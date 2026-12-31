#set heading(numbering: "1.1")
= Введение <intro>
Обычный *жирный* и _курсив_, `код`, ссылка #link("https://typst.app")[Typst] и @intro.
Формула $a^2 + b^2 = c^2$ и сноска#footnote[Текст сноски].

== Списки
- один
- два
  + вложенный

```rust
fn main() {}
```

#figure(table(columns: 2, [A], [B], [1], [2]), caption: [Таблица])

$ sum_(i=1)^n i $

#figure(image("pixel.png", alt: "Пиксель"), caption: [Рисунок])

#pagebreak()

+ первый
+ второй
