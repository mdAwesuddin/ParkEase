import { useEffect, useRef, type ReactNode } from 'react'
import { useAppDispatch } from '@/app/hooks'
import { useRefreshSessionMutation } from './authApi'
import { finishBootstrap, setCredentials } from './authSlice'

export function SessionBootstrap({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch()
  const [refreshSession] = useRefreshSessionMutation()
  const initializedRef = useRef(false)

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true

    void refreshSession()
      .unwrap()
      .then((data) => {
        dispatch(
          setCredentials({
            accessToken: data.accessToken,
            user: data.user,
          }),
        )
      })
      .catch(() => {
        dispatch(finishBootstrap())
      })
  }, [dispatch, refreshSession])

  return <>{children}</>
}
