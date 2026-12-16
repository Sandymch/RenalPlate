// Comparison keys only. Keep the original spelling in the draft and reminder.
// Handle ambiguous endings explicitly (cookies vs berries, tomatoes vs toes).
const forms = new Map([
    ['tomatoes', 'tomato'], ['potatoes', 'potato'], ['mangoes', 'mango'],
    ['chillies', 'chilli'], ['chilies', 'chili'],
    ['cookies', 'cookie'], ['pies', 'pie'], ['smoothies', 'smoothie'],
    ['brownies', 'brownie'], ['anchovies', 'anchovy'], ['leaves', 'leaf'],
    ['loaves', 'loaf'], ['fishes', 'fish'],
])

function singular(word) {
    if (forms.has(word)) return forms.get(word)
    if (word.length < 4 || /(?:ss|us|haggis|series|species|molasses|does)$/.test(word)) return word
    if (/[^aeiou]ies$/.test(word)) return word.slice(0, -3) + 'y'
    if (/(?:ches|shes|sses|xes|zzes)$/.test(word)) return word.slice(0, -2)
    return word.slice(0, -1)
}

export const foodWordKey = (text) => text.replace(/\b[a-z]+s\b/g, singular)
