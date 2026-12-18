import fs from 'node:fs'
import path from 'node:path'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import NotFoundViewDefault, { NotFoundView } from './index'

describe('NotFoundView & static 404.html', () => {
  it('exports named and default component with accessible heading hierarchy and zero inline styles', () => {
    expect(NotFoundViewDefault).toBe(NotFoundView)

    const onNavigate = vi.fn()
    const { container } = render(
      <NotFoundView requestedPath="/unknown?mode=bad" onNavigate={onNavigate} />,
    )

    const h1s = container.querySelectorAll('h1')
    const h2s = container.querySelectorAll('h2')
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toHaveTextContent('Page Not Found')
    expect(h2s).toHaveLength(1)
    expect(h2s[0]).toHaveTextContent('Jump directly to a tool')

    expect(screen.getByText('HTTP 404')).toBeInTheDocument()
    expect(screen.getByText('/unknown?mode=bad')).toBeInTheDocument()

    for (const btn of container.querySelectorAll('button')) {
      expect(btn).toHaveAttribute('type', 'button')
    }
    expect(container.querySelector('[style]')).toBeNull()
  })

  it('safely renders arbitrary requested paths without HTML injection and navigates via action and tool buttons', () => {
    const onNavigate = vi.fn()
    const untrustedPath = '/<img src=x onerror=alert(1)>'
    const { container } = render(
      <NotFoundView requestedPath={untrustedPath} onNavigate={onNavigate} />,
    )

    expect(screen.getByText(untrustedPath)).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Return to Dashboard' }))
    expect(onNavigate).toHaveBeenLastCalledWith('secure-boot')

    fireEvent.click(screen.getByRole('button', { name: 'Education Center' }))
    expect(onNavigate).toHaveBeenLastCalledWith('education-center')

    const chainBtn = screen.getByRole('button', { name: /Chain Validator/i })
    expect(screen.getByRole('status')).toHaveTextContent(
      'Target route not found — select a destination',
    )
    fireEvent.mouseEnter(chainBtn)
    expect(screen.getByRole('status')).toHaveTextContent('Route locked: Chain Validator')
    fireEvent.mouseLeave(chainBtn)
    expect(screen.getByRole('status')).toHaveTextContent(
      'Target route not found — select a destination',
    )

    fireEvent.click(chainBtn)
    expect(onNavigate).toHaveBeenLastCalledWith('chain-validator')

    fireEvent.click(screen.getByRole('button', { name: /Remote TLS Scanner/i }))
    expect(onNavigate).toHaveBeenLastCalledWith('tls-scanner')

    fireEvent.click(screen.getByRole('button', { name: /Format Converter/i }))
    expect(onNavigate).toHaveBeenLastCalledWith('format-converter')

    fireEvent.click(screen.getByRole('button', { name: /Trust Store/i }))
    expect(onNavigate).toHaveBeenLastCalledWith('trust-store')

    expect(screen.getByText('ERR_ROUTE_NOT_FOUND // 0x404')).toBeInTheDocument()
  })

  it('omits requested route box when requestedPath is absent and ships static public/404.html with CipherRelic astrolabe', () => {
    render(<NotFoundView onNavigate={vi.fn()} />)
    expect(screen.queryByText('Requested route:')).not.toBeInTheDocument()

    const static404Path = path.resolve(process.cwd(), 'public/404.html')
    const html = fs.readFileSync(static404Path, 'utf8')
    expect(html).toContain('<meta name="robots" content="noindex" />')
    expect(html).toContain('href="/"')
    expect(html).toContain("data-theme='light'")
    expect(html).toContain('id="relic-stage"')
    expect(html).toContain('id="relic-optic"')
  })

  it('tracks mouse pointer smoothly via rAF, guards touch/zero viewport, respects reduced motion, and handles CTA focus', () => {
    const rafQueue: FrameRequestCallback[] = []
    let nextRafId = 1
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return nextRafId++
    })
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    const matchMediaSpy = vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: false,
    } as MediaQueryList)

    const { container, unmount } = render(<NotFoundView onNavigate={vi.fn()} />)

    // Focus / blur on primary CTA updates status relay
    const dashBtn = screen.getByRole('button', { name: 'Return to Dashboard' })
    fireEvent.focus(dashBtn)
    expect(screen.getByRole('status')).toHaveTextContent('Route locked: Return to Dashboard')
    fireEvent.blur(dashBtn)
    expect(screen.getByRole('status')).toHaveTextContent(
      'Target route not found — select a destination',
    )

    const stage = container.querySelector('[class*="relicStage"]') as HTMLDivElement
    expect(stage).not.toBeNull()
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      top: 100,
      width: 240,
      height: 240,
      right: 340,
      bottom: 340,
      x: 100,
      y: 100,
      toJSON: () => ({}),
    })

    // Touch events are ignored
    const touchEvent = new Event('pointermove') as PointerEvent
    Object.defineProperty(touchEvent, 'pointerType', { value: 'touch' })
    window.dispatchEvent(touchEvent)
    expect(rafSpy).not.toHaveBeenCalled()

    // Zero-viewport guard prevents NaN transforms
    const origWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 0 })
    const zeroEvent = new Event('pointermove') as PointerEvent
    Object.defineProperty(zeroEvent, 'pointerType', { value: 'mouse' })
    Object.defineProperty(zeroEvent, 'clientX', { value: 300 })
    Object.defineProperty(zeroEvent, 'clientY', { value: 250 })
    window.dispatchEvent(zeroEvent)
    expect(rafSpy).not.toHaveBeenCalled()
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth || 1024 })

    // Mouse move schedules rAF and drives tilt + optic/iris transforms until convergence
    const mouseEvent = new Event('pointermove') as PointerEvent
    Object.defineProperty(mouseEvent, 'pointerType', { value: 'mouse' })
    Object.defineProperty(mouseEvent, 'clientX', { value: 420 })
    Object.defineProperty(mouseEvent, 'clientY', { value: 320 })
    window.dispatchEvent(mouseEvent)
    expect(rafSpy).toHaveBeenCalled()

    let frames = 0
    while (rafQueue.length > 0 && frames < 120) {
      const cb = rafQueue.shift()!
      cb(frames * 16)
      frames += 1
    }
    expect(frames).toBeGreaterThan(1)
    expect(container.querySelector('[transform*="translate("]')).not.toBeNull()

    // Pointer leave schedules return-to-center animation, and unmount cancels active rAF
    document.dispatchEvent(new Event('pointerleave'))
    expect(rafQueue.length).toBeGreaterThan(0)
    unmount()
    expect(cancelRafSpy).toHaveBeenCalled()

    // Reduced-motion disables pointer listeners entirely
    rafSpy.mockClear()
    matchMediaSpy.mockReturnValue({ matches: true } as MediaQueryList)
    render(<NotFoundView onNavigate={vi.fn()} />)
    window.dispatchEvent(mouseEvent)
    expect(rafSpy).not.toHaveBeenCalled()

    vi.restoreAllMocks()
  })
})
