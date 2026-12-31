/** Does nobody else need the page's numbers once they are on the card? With `&webgl` (tools that compare on one page) a real WebGL does, and lets go of them itself. */
export const alone = typeof location === 'undefined' || !new URLSearchParams(location.search).has('webgl');
