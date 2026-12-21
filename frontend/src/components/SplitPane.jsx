import React, { useState, useRef, useCallback, useEffect } from 'react'

/**
 * Draggable split pane component.
 * Supports horizontal layout (panels side by side) with draggable dividers.
 *
 * Props:
 * - children: array of panels (each panel is a React node)
 * - sizes: initial size percentages (e.g. [33, 34, 33])
 * - minSizes: minimum size percentages (e.g. [15, 15, 15])
 * - onResize: callback when sizes change
 * - collapsible: which panels can be collapsed (e.g. [true, false, true])
 * - collapsed: which panels are currently collapsed (e.g. [false, false, false])
 * - onCollapse: callback when a panel is collapsed/expanded
 * - className: additional classes for the container
 */
export default function SplitPane({
  children,
  sizes: initialSizes,
  minSizes = [],
  onResize,
  collapsible = [],
  collapsed = [],
  onCollapse,
  className = '',
  direction = 'horizontal',
}) {
  const [sizes, setSizes] = useState(initialSizes)
  const containerRef = useRef(null)
  const draggingRef = useRef(null) // { index, startX, startSizes }
  const [isDragging, setIsDragging] = useState(false)

  // Sync internal sizes when prop changes (e.g. layout mode change)
  useEffect(() => {
    setSizes(initialSizes)
  }, [initialSizes])

  const validChildren = React.Children.toArray(children).filter(Boolean)
  const count = validChildren.length

  // Ensure sizes array matches children count
  const currentSizes = sizes.length === count ? sizes : Array(count).fill(100 / count)

  const handleMouseDown = useCallback((e, dividerIndex) => {
    e.preventDefault()
    e.stopPropagation()
    draggingRef.current = {
      index: dividerIndex,
      startX: direction === 'horizontal' ? e.clientX : e.clientY,
      startSizes: [...currentSizes],
    }
    setIsDragging(true)
  }, [currentSizes, direction])

  // 触摸事件支持：移动端拖拽分割线
  const handleTouchStart = useCallback((e, dividerIndex) => {
    if (e.touches.length !== 1) return
    e.preventDefault()
    e.stopPropagation()
    const touch = e.touches[0]
    draggingRef.current = {
      index: dividerIndex,
      startX: direction === 'horizontal' ? touch.clientX : touch.clientY,
      startSizes: [...currentSizes],
    }
    setIsDragging(true)
  }, [currentSizes, direction])

  useEffect(() => {
    if (!isDragging) return

    const handleMouseMove = (e) => {
      if (!draggingRef.current || !containerRef.current) return

      const { index, startX, startSizes } = draggingRef.current
      const containerSize = direction === 'horizontal'
        ? containerRef.current.offsetWidth
        : containerRef.current.offsetHeight
      const currentPos = direction === 'horizontal' ? e.clientX : e.clientY
      const deltaPercent = ((currentPos - startX) / containerSize) * 100

      // Adjust the two panels adjacent to the divider
      const newSizes = [...startSizes]
      const leftIdx = index
      const rightIdx = index + 1

      const minLeft = minSizes[leftIdx] || 5
      const minRight = minSizes[rightIdx] || 5

      // Calculate the maximum delta in each direction
      const maxDeltaRight = startSizes[rightIdx] - minRight
      const maxDeltaLeft = startSizes[leftIdx] - minLeft

      let actualDelta = deltaPercent
      if (actualDelta > maxDeltaRight) actualDelta = maxDeltaRight
      if (actualDelta < -maxDeltaLeft) actualDelta = -maxDeltaLeft

      newSizes[leftIdx] = startSizes[leftIdx] + actualDelta
      newSizes[rightIdx] = startSizes[rightIdx] - actualDelta

      setSizes(newSizes)
      onResize?.(newSizes)
    }

    const handleTouchMove = (e) => {
      if (!draggingRef.current || !containerRef.current || e.touches.length !== 1) return
      const touch = e.touches[0]
      const { index, startX, startSizes } = draggingRef.current
      const containerSize = direction === 'horizontal'
        ? containerRef.current.offsetWidth
        : containerRef.current.offsetHeight
      const currentPos = direction === 'horizontal' ? touch.clientX : touch.clientY
      const deltaPercent = ((currentPos - startX) / containerSize) * 100

      const newSizes = [...startSizes]
      const leftIdx = index
      const rightIdx = index + 1

      const minLeft = minSizes[leftIdx] || 5
      const minRight = minSizes[rightIdx] || 5

      const maxDeltaRight = startSizes[rightIdx] - minRight
      const maxDeltaLeft = startSizes[leftIdx] - minLeft

      let actualDelta = deltaPercent
      if (actualDelta > maxDeltaRight) actualDelta = maxDeltaRight
      if (actualDelta < -maxDeltaLeft) actualDelta = -maxDeltaLeft

      newSizes[leftIdx] = startSizes[leftIdx] + actualDelta
      newSizes[rightIdx] = startSizes[rightIdx] - actualDelta

      setSizes(newSizes)
      onResize?.(newSizes)
    }

    const handleMouseUp = () => {
      draggingRef.current = null
      setIsDragging(false)
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    document.addEventListener('touchmove', handleTouchMove, { passive: false })
    document.addEventListener('touchend', handleMouseUp)

    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
      document.removeEventListener('touchmove', handleTouchMove)
      document.removeEventListener('touchend', handleMouseUp)
    }
  }, [isDragging, minSizes, onResize, direction])

  // Check if a panel is collapsed
  const isPanelCollapsed = (idx) => collapsed[idx] === true

  // Calculate effective sizes accounting for collapsed panels
  const visibleIndices = validChildren.map((_, i) => i).filter((i) => !isPanelCollapsed(i))
  const totalCollapsedSize = currentSizes.reduce((sum, s, i) => isPanelCollapsed(i) ? sum + s : sum, 0)
  const visibleTotal = visibleIndices.reduce((sum, i) => sum + currentSizes[i], 0) || 1

  return (
    <div
      ref={containerRef}
      className={`flex ${direction === 'horizontal' ? 'flex-row' : 'flex-col'} h-full w-full overflow-hidden ${className}`}
    >
      {validChildren.map((child, idx) => {
        const isCollapsed = isPanelCollapsed(idx)
        const flexBasis = isCollapsed ? '0%' : `${(currentSizes[idx] / visibleTotal) * 100}%`
        const showDividerAfter = idx < count - 1 && !isCollapsed && !isPanelCollapsed(idx + 1)

        return (
          <React.Fragment key={idx}>
            {/* Panel */}
            <div
              style={{ flexBasis, flexGrow: 0, flexShrink: 0 }}
              className={`overflow-hidden ${isCollapsed ? 'hidden' : ''} relative`}
            >
              {child}
            </div>

            {/* Divider */}
            {showDividerAfter && (
              <div
                onMouseDown={(e) => handleMouseDown(e, idx)}
                onTouchStart={(e) => handleTouchStart(e, idx)}
                onDoubleClick={() => {
                  // Double-click to toggle collapse of the left panel
                  if (collapsible[idx] && onCollapse) {
                    onCollapse(idx)
                  }
                }}
                role="separator"
                aria-orientation={direction === 'horizontal' ? 'vertical' : 'horizontal'}
                aria-label="拖动调整面板大小"
                className={`shrink-0 group relative z-10 ${
                  direction === 'horizontal'
                    ? `w-1 cursor-col-resize hover:w-1.5 transition-all`
                    : `h-1 cursor-row-resize hover:h-1.5 transition-all`
                } ${isDragging ? 'bg-primary/50' : 'bg-border hover:bg-primary/40'}`}
              >
                {/* Visual handle */}
                <div className={`absolute ${
                  direction === 'horizontal'
                    ? 'top-1/2 -translate-y-1/2 -left-1 w-3 h-12 rounded-full bg-transparent group-hover:bg-surface-active/50'
                    : 'left-1/2 -translate-x-1/2 -top-1 h-3 w-12 rounded-full bg-transparent group-hover:bg-surface-active/50'
                } flex items-center justify-center transition-all`} />
                {/* Collapse button */}
                {collapsible[idx] && (
                  <button
                    onClick={(e) => { e.stopPropagation(); onCollapse?.(idx) }}
                    className={`absolute z-20 p-0.5 rounded bg-surface border border-border text-content-subtle hover:text-primary hover:border-primary opacity-0 group-hover:opacity-100 transition-all ${
                      direction === 'horizontal'
                        ? 'top-2 left-1/2 -translate-x-1/2'
                        : 'left-2 top-1/2 -translate-y-1/2'
                    }`}
                    title="折叠面板"
                  >
                    {direction === 'horizontal'
                      ? <span className="text-xs">‹</span>
                      : <span className="text-xs">˄</span>}
                  </button>
                )}
              </div>
            )}

            {/* Expand button for collapsed panel */}
            {isCollapsed && collapsible[idx] && (
              <div className="shrink-0 flex items-center justify-center bg-surface-hover border-r border-border p-1">
                <button
                  onClick={() => onCollapse?.(idx)}
                  className="p-1.5 rounded-lg text-content-muted hover:text-primary hover:bg-surface-active transition-all"
                  title="展开面板"
                >
                  {direction === 'horizontal'
                    ? <span className="text-sm">›</span>
                    : <span className="text-sm">˅</span>}
                </button>
              </div>
            )}
          </React.Fragment>
        )
      })}
    </div>
  )
}
