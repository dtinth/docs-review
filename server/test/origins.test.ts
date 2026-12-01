import { expect, test } from 'bun:test'
import { isAllowedOrigin, originMatches } from '../src/origins'

test('exact origins match exactly, ignoring case and a trailing slash', () => {
  expect(originMatches('https://docs.example.com', 'https://docs.example.com')).toBe(true)
  expect(originMatches('https://docs.example.com/', 'https://Docs.Example.com')).toBe(true)
  expect(originMatches('https://docs.example.com', 'http://docs.example.com')).toBe(false)
  expect(originMatches('https://docs.example.com', 'https://docs.example.com:8443')).toBe(false)
})

test('a * matches within one DNS label', () => {
  const pattern = 'https://mysite--pr-*.web.app'
  expect(originMatches(pattern, 'https://mysite--pr-12-a1b2c3d4.web.app')).toBe(true)
  expect(originMatches(pattern, 'https://mysite--pr-.web.app')).toBe(false)
  expect(originMatches(pattern, 'https://mysite--pr-1.x.web.app')).toBe(false)
  expect(originMatches(pattern, 'https://x.mysite--pr-1.web.app')).toBe(false)
  expect(originMatches(pattern, 'https://mysite--pr-1.web.app.evil.com')).toBe(false)
  expect(originMatches(pattern, 'https://evil.com/.web.app')).toBe(false)
  expect(originMatches('https://*--mysite.netlify.app', 'https://my-branch--mysite.netlify.app')).toBe(true)
})

test('scheme and port must still match', () => {
  expect(originMatches('https://pr-*.example.com', 'http://pr-1.example.com')).toBe(false)
  expect(originMatches('http://localhost:*', 'http://localhost:3000')).toBe(false)
  expect(originMatches('http://pr-*.localhost:4100', 'http://pr-1.localhost:4100')).toBe(true)
  expect(originMatches('http://pr-*.localhost:4100', 'http://pr-1.localhost:4101')).toBe(false)
})

test('a bare *, or more than one *, matches nothing', () => {
  expect(originMatches('*', 'https://docs.example.com')).toBe(false)
  expect(originMatches('https://*', 'https://docs.example.com')).toBe(false)
  expect(originMatches('https://*-*.example.com', 'https://a-b.example.com')).toBe(false)
  expect(isAllowedOrigin(['*', 'https://docs.example.com'], 'https://docs.example.com')).toBe(true)
})
