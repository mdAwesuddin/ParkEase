import { MotionConfig } from 'framer-motion'
import { Provider } from 'react-redux'
import { AppRouter } from '@/app/router'
import { store } from '@/app/store'

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <Provider store={store}>
        <AppRouter />
      </Provider>
    </MotionConfig>
  )
}
