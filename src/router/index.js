import { createRouter, createWebHistory } from 'vue-router'

const routes = [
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
  }
]


const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

export default router
