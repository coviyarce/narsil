// Reverse (PLAN 3.4, 0.1 catalogue): plays the pattern backwards, printed as .rev() on the selected track. No properties.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'reverse',
    form: 'method',
    fn: 'rev',
    docs: '/learn/time-modifiers/#rev',
    kind: 'transform',
    stage: 1,
    group: 'Change the pattern',
    label: 'Reverse',
    icon: 'arrow-left-right',
    props: [],
    placement: 'on-track',
    glossary: 'Plays the pattern backwards, so the last sound comes first. Useful for rising fills that lead into a drop.',
    example: 's("bd sd [~ bd] sd").rev()',
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
