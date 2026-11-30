import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { Route, Routes, StaticRouter } from 'react-router';
import AuthPage from '../pages/AuthPage';

// Server side rendering keeps these tests in the node environment with no
// network: nothing here calls fetch.
vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('network disabled in tests'))));

function render(url: string) {
  return renderToString(
    createElement(
      StaticRouter,
      { location: url },
      createElement(Routes, null, createElement(Route, { path: '/auth', element: createElement(AuthPage) })),
    ),
  );
}

describe('router integration', () => {
  it('renders the sign in form by default', () => {
    const html = render('/auth');
    expect(html).toContain('type="password"');
  });

  it('opens the register form from the mode query parameter', () => {
    const login = render('/auth');
    const register = render('/auth?mode=register');
    expect(register).not.toEqual(login);
    expect(register).toContain('type="password"');
  });
});
