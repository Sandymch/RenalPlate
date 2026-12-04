import { createRouter, createWebHistory } from 'vue-router'
import { storage, auth } from '../api/index.js'
import {
  loadAccountSession,
  saveAccountSession,
  clearAccountSession,
} from '../auth/session.js'

import { readMode } from '../prototype/dataScope.js'
import { accountAcknowledged, loadLocalProfile } from '../prototype/localProfile.js'
import { entryDecision } from './entryGuard.js'

const routes = [
  // the site address opens Home (D-098)
  {
    path: '/',
    redirect: '/home'
  },
  // first use and Exit profile: Welcome, local profile, Before you begin (DH-ACC-002 Phase B)
  {
    path: '/welcome',
    name: 'welcome',
    component: () => import('../views/WelcomeView.vue'),
    meta: { step: 'entry' }
  },
  {
    path: '/welcome/log-in',
    name: 'welcome-login',
    component: () => import('../views/WelcomeView.vue'),
    meta: { step: 'login' }
  },
  {
    path: '/welcome/create-account',
    name: 'welcome-register',
    component: () => import('../views/WelcomeView.vue'),
    meta: { step: 'register' }
  },
  {
    path: '/welcome/profile',
    name: 'welcome-profile',
    component: () => import('../views/WelcomeView.vue'),
    meta: { step: 'profile' }
  },
  {
    path: '/welcome/before-you-begin',
    name: 'welcome-acknowledge',
    component: () => import('../views/WelcomeView.vue'),
    meta: { step: 'acknowledge' }
  },
  // Getting Started guide: automatic once for a new profile, reopenable from Account (D-111)
  {
    path: '/getting-started',
    name: 'getting-started',
    component: () => import('../views/GettingStartedView.vue')
  },
  {
    path: '/home',
    name: 'home',
    component: () => import('../views/HomeView.vue')
  },
  {
    path: '/explore',
    name: 'explore',
    component: () => import('../views/ExploreView.vue')
  },
  {
    path: '/explore/:id',
    name: 'explore-item',
    component: () => import('../views/ExploreItemView.vue')
  },
  {
    path: '/learning',
    name: 'learning',
    component: () => import('../views/LearningView.vue')
  },
  {
    path: '/learning/topics/:key',
    name: 'learn-topic',
    component: () => import('../views/LearnTopicView.vue')
  },
  {
    path: '/learning/:id',
    name: 'learn-article',
    component: () => import('../views/LearnArticleView.vue')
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

// read fresh on every navigation: the profile and mode can change in this tab
router.beforeEach(async (to) => {
  const mode = readMode(storage)

  let account = null
  if (mode !== 'demo' && auth.available) {
    try {
      const response = await auth.me()
      account = response.data
      if (!auth.isCurrentAccount(account.uid)) return false
      const email = account.email
      const current = loadAccountSession(storage)

      if (current?.email !== email) {
        saveAccountSession(storage, { email })
      }
    } catch (error) {
      if (error.status === 401) {
        clearAccountSession(storage)
      } else {
        console.error('Unable to check sign-in state.', error)
        return false
      }
    }
  }

  return entryDecision({
    to,
    mode,
    profile: auth.available ? null : loadLocalProfile(storage),
    account,
    accountAcknowledged: auth.available && accountAcknowledged(storage),
    accountsOn: auth.available,
  }) ?? true
})

export default router
