import '@testing-library/jest-dom';

const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);

// Minimal HTML5 Canvas getContext & window.scrollTo shims for jsdom/happy-dom test environments
if (typeof HTMLCanvasElement !== 'undefined') {
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  if (isJsdom || !origGetContext || typeof origGetContext !== 'function') {
    HTMLCanvasElement.prototype.getContext = function () {
      return {
        fillStyle: '',
        strokeStyle: '',
        globalAlpha: 1,
        fillRect: () => {},
        clearRect: () => {},
        getImageData: () => ({ data: [] }),
        putImageData: () => {},
        createImageData: () => [],
        createLinearGradient: () => ({ addColorStop: () => {} }),
        createRadialGradient: () => ({ addColorStop: () => {} }),
        setTransform: () => {},
        drawImage: () => {},
        save: () => {},
        fillText: () => {},
        restore: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        closePath: () => {},
        stroke: () => {},
        translate: () => {},
        scale: () => {},
        rotate: () => {},
        arc: () => {},
        fill: () => {},
        measureText: () => ({ width: 0 }),
        transform: () => {},
        rect: () => {},
        clip: () => {},
      } as any;
    };
  }
}

if (typeof window !== 'undefined' && (isJsdom || typeof window.scrollTo !== 'function')) {
  window.scrollTo = () => {};
}

