// Subtract (PLAN 3.4, 0.1 catalogue): takes a value away from every note of the selected pattern, printed as .sub(...) inside the pattern.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'subtract',
    form: 'method',
    fn: 'sub',
    docs: '/functions/value-modifiers/#sub',
    kind: 'transform',
    stage: 1,
    group: 'Change the pattern',
    label: 'Subtract',
    icon: 'minus',
    props: [{ name: 'amount', label: 'Amount', type: 'pattern', default: '7', primary: true }],
    placement: 'in-pattern',
    glossary: 'Takes a number away from every note in a pattern. Subtracting 7 from a note moves it down a fifth, and a pattern such as "<7 5>" changes the amount each cycle.',
    example: 'n("7 9 11".sub("<7 5>")).scale("g:minor")',
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
