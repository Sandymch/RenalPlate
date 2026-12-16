const sodiumUrl = 'https://www.niddk.nih.gov/-/media/Files/Health-Information/Health-Professionals/Kidney-Disease/SodiumTipsforPeopleCKD_EN.pdf#page=2'
const sodiumSource = {
    organisation: 'National Institute of Diabetes and Digestive and Kidney Diseases',
    title: 'Sodium: Tips for People with Chronic Kidney Disease',
    url: sodiumUrl,
    section: 'Foods higher in sodium and reading the Nutrition Facts label, pp. 2–3',
    verified: true,
}

export const FOOD_REMINDER_RULES = [
    {
        id: 'ckd-star-fruit',
        version: '1',
        status: 'approved',
        title: 'Star fruit and kidney disease',
        statement: 'Check the ingredients for star fruit. People with kidney disease should avoid foods that contain star fruit.',
        terms: ['star fruit', 'starfruit', 'carambola', '楊桃', '杨桃'],
        excludeTerms: ['star fruit shape', 'star fruit shaped', '楊桃形狀', '楊桃造型', '杨桃形状', '杨桃造型'],
        checkIngredients: true,
        source: {
            organisation: 'Taiwan Health Promotion Administration',
            title: 'Does eating star fruit worsen kidney function?',
            url: 'https://www.hpa.gov.tw/Pages/Detail.aspx?nodeid=127&pid=16927',
            verified: true,
        },
        learnArticleId: 'star-fruit-and-kidney-disease',
    },
    {
        id: 'ckd-sodium-processed-meat',
        version: '1',
        status: 'approved',
        title: 'Check sodium in processed meat',
        statement: 'Sodium varies by product and recipe. Check the label or recipe and consider the portion of processed meat you actually ate.',
        terms: ['ham', 'bacon', 'corned beef', 'hot dog', 'luncheon meat', 'sausage', '火腿', '培根', '熱狗', '热狗', '午餐肉', '香腸', '香肠', '鹹牛肉', '咸牛肉'],
        excludeTerms: ['vegan ham', 'vegan bacon', 'vegan sausage', 'plant-based sausage', 'plant-based bacon', '素火腿', '素培根', '素香腸', '素香肠'],
        source: sodiumSource,
    },
    {
        id: 'ckd-sodium-pickled-vegetables',
        version: '1',
        status: 'approved',
        title: 'Check sodium in pickled vegetables',
        statement: 'Sodium varies with the brine, recipe and product. Check the label or recipe and consider how much of the pickled vegetables you actually ate.',
        terms: ['pickled vegetables', 'pickled cucumber', 'pickled cabbage', 'pickled mustard greens', 'kimchi', '醃漬蔬菜', '腌渍蔬菜', '醃黃瓜', '腌黄瓜', '醃高麗菜', '醃芥菜', '腌芥菜', '泡菜'],
        excludeTerms: ['kimchi flavour', 'kimchi flavor', 'kimchi seasoning', '泡菜風味', '泡菜风味', '泡菜調味粉', '泡菜调味粉'],
        source: sodiumSource,
    },
    {
        id: 'ckd-sodium-named-sauces',
        version: '1',
        status: 'approved',
        title: 'Check sodium in sauces',
        statement: 'Sodium varies by sauce and recipe. Check the label or recipe and consider how much sauce you actually used or ate.',
        terms: ['soy sauce', 'teriyaki sauce', 'barbecue sauce', 'bbq sauce', 'ketchup', '醬油', '酱油', '照燒醬', '照烧酱', '烤肉醬', '烤肉酱', '番茄醬', '番茄酱', '蕃茄醬'],
        excludeTerms: ['soy sauce flavour', 'soy sauce flavor', 'teriyaki flavour', 'teriyaki flavor', '醬油風味', '酱油风味', '照燒風味', '照烧风味'],
        source: {
            ...sodiumSource,
            title: 'Healthy Eating for Adults with Chronic Kidney Disease',
            url: 'https://www.niddk.nih.gov/health-information/kidney-disease/chronic-kidney-disease-ckd/healthy-eating-adults-chronic-kidney-disease',
            section: 'Sodium',
        },
    },
]
