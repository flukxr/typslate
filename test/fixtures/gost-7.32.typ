// A research report with no formatting of its own beyond the title page and
// numbers to refer to: the style has to supply fonts, captions and spacing.
#set text(lang: "ru")
#set heading(numbering: "1.1")
#set math.equation(numbering: "(1)")

#page(numbering: none)[
  #align(center)[НАИМЕНОВАНИЕ ОРГАНИЗАЦИИ]
  #v(1fr)
  #align(center)[
    ОТЧЕТ \
    О НАУЧНО-ИССЛЕДОВАТЕЛЬСКОЙ РАБОТЕ

    Учет заявок

    (заключительный)
  ]
  #v(1fr)
  #align(center)[Город 2027]
]

= Список исполнителей

Руководитель темы — фамилия, имя, отчество.

= Реферат

Отчет 12 с., 2 рис., 2 табл., 1 источн., 2 прил.

ЗАЯВКА, УЧЕТ, СИСТЕМА

#outline()

= Термины и определения

В настоящем отчете применяют следующие термины:

Заявка — обращение пользователя.

= Перечень сокращений и обозначений

БД — база данных

= Введение

Цель работы — разработать систему. Схема показана на @fig:scheme.

= Анализ предметной области.

== Обзор решений

Сравнение приведено ниже (@tab:compare). @fig:scheme показывает процесс.

#figure(rect(width: 4cm, height: 2cm), caption: [Схема процесса.]) <fig:scheme>

- заявки теряются,
- нет истории.

#figure(
  table(
    columns: 2,
    [Система], [Цена],
    [Первая], [],
    [Вторая], [бесплатно],
  ),
  caption: [Сравнение систем],
) <tab:compare>

=== Требования

+ прием заявок:
  + через форму,
  + по почте,
+ отчеты.

==== Прием

$ T = t_1 + t_2 $ <eq:time>

где $t_1$ — время обработки;

$t_2$ — время ожидания.

По @eq:time[формуле] считается время.

= Проектирование структуры и архитектуры программного продукта

Модель показана в @lst:model, порядок — в @sec:order.

#figure(
  ```python
  class Request:

      id = 1
  ```,
  caption: [Модель заявки],
) <lst:model>

== Порядок работы <sec:order>

#figure(rect(), caption: [Структура])

$ S = T / n $

= Заключение

Система разработана. Окно показано на @fig:window (@app:manual).

= Список литературы

+ Автор, А. А. Название книги. — Город : Издательство, 2020. — 100 с.

= Руководство пользователя <app:manual>

== Назначение

#figure(rect(), caption: [Главное окно]) <fig:window>

#figure(table(columns: 1, [Поле], [Имя]), caption: [Поля])

$ a = b $

= Приложение Б. Листинг программы

#raw(block: true, range(30).map(n => "line " + str(n)).join("\n"))
