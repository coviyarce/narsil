// Add (PLAN 3.4, 0.1 catalogue): adds a value to every note of the selected pattern, printed as .add(...) inside the pattern.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'add',
    form: 'method',
    fn: 'add',
    docs: '/functions/value-modifiers/#add',
    kind: 'transform',
    stage: 1,
    group: 'Change the pattern',
    label: 'Add',
    icon: 'plus',
    props: [{ name: 'amount', label: 'Amount', type: 'pattern', default: '7', primary: true }],
    placement: 'in-pattern',
    glossary: 'Adds a number to every note in a pattern. Adding 7 to a note in a scale moves it up a fifth, and a pattern such as "<7 5>" changes the amount each cycle.',
    example: 'n("0 2 4".add("<7 5>")).scale("g:minor")',
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
