import { createRouter, createWebHistory } from 'vue-router'

const routes = [
  // the site address opens Home (D-098)
  {
    path: '/',
    redirect: '/home'
  },
  {
    path: '/home',
    name: 'home',
    component: () => import('../views/HomeView.vue')
  },
  {
    path: '/learning',
    name: 'learning',
    component: () => import('../views/LearningView.vue')
  },
  {
    path: '/nutrition-goals',
    name: 'nutrition-goals',
    component: () => import('../views/NutritionGoalsView.vue')
  },
  {
    path: '/meal-records',
    name: 'meal-records',
    component: () => import('../views/MealRecordsView.vue')
  },
  {
    path: '/account',
    name: 'account',
    component: () => import('../views/AccountView.vue')
  },
  // any unknown address: a page that points back instead of a blank screen (D-098)
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('../views/NotFoundView.vue')
  }
]


const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

export default router
