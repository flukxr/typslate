// A thesis with no formatting of its own beyond the title page: the style
// has to supply fonts, numbers, captions and spacing.
#set text(lang: "ru")
#set math.equation(numbering: "(1)")

#page(numbering: none)[
  #align(center)[
    Государственное образовательное учреждение \
    «Северный государственный университет»
  ]
  #v(1fr)
  #align(center)[
    #text(size: 16pt, weight: "bold")[ВЫПУСКНАЯ КВАЛИФИКАЦИОННАЯ РАБОТА]

    #text(size: 18pt, weight: "bold")[тема: «УЧЁТ ЗАЯВОК»]
  ]
  #v(1fr)
  #align(center)[Город, 2027]
]

#page[
  #align(center)[*ЗАДАНИЕ \ НА ВЫПУСКНУЮ КВАЛИФИКАЦИОННУЮ РАБОТУ БАКАЛАВРА*]

  *Студенту* _Фамилии Имени Отчеству_.
]

= Аннотация

Работа посвящена учёту заявок.

= Abstract

The work is devoted to request tracking.

#outline()

= Введение

Цель работы — разработать систему. Схема показана на @fig:scheme.

= Анализ предметной области

== Обзор решений.

Сравнение приведено ниже (@tab:compare). @fig:scheme показывает процесс.

#figure(rect(width: 4cm, height: 2cm), caption: [Схема процесса.]) <fig:scheme>

- заявки теряются;
- нет истории.

#figure(
  table(
    columns: 2,
    [Система], [Цена],
    [Redmine], [],
    [Zammad], [бесплатно],
  ),
  caption: [Сравнение систем],
) <tab:compare>

=== Требования

+ приём заявок:
  + через форму;
  + по почте;
+ отчёты.

$ T = t_1 + t_2 $ <eq:time>

где $t_1$ — время обработки.

$ S = T / n $

По @eq:time[формуле] считается время.

= Проектирование структуры и архитектуры программного продукта

== Модель данных

Модель показана в @lst:model.

#figure(
  ```python
  class Request:

      id = 1
  ```,
  caption: [Модель заявки],
) <lst:model>

#figure(
  table(columns: 2, table.header([Поле], [Тип]), [id], [int]),
  caption: [Поля],
)

#figure(rect(), caption: [Структура])

= Заключение

Система разработана.

= Список сокращений

ВКР – выпускная квалификационная работа.

= Список литературы

+ Шляндин, В.М. Цифровые измерительные устройства.

= Руководство пользователя

== Назначение

Окно показано на @fig:window.

#figure(rect(), caption: [Главное окно]) <fig:window>

= Приложение Б. Листинг программы

#raw(block: true, range(30).map(n => "line " + str(n)).join("\n"))
