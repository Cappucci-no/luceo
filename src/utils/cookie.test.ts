import type { Cookie, SignedCookie } from './cookie'
import { parseCookie, parseSignedCookie, serializeCookie, serializeSignedCookie } from './cookie'

describe('Parse cookie', () => {
  it('Should parseCookie cookies', () => {
    const cookieString = 'yummy_cookie=choco; tasty_cookie = strawberry '
    const cookie: Cookie = parseCookie(cookieString)
    expect(cookie['yummy_cookie']).toBe('choco')
    expect(cookie['tasty_cookie']).toBe('strawberry')
  })

  it('Should trim only SP and HTAB around cookie pairs', () => {
    const cookieString = '\tyummy_cookie=choco;\t tasty_cookie = strawberry \t'
    const cookie: Cookie = parseCookie(cookieString)
    expect(cookie['yummy_cookie']).toBe('choco')
    expect(cookie['tasty_cookie']).toBe('strawberry')
  })

  it('Should parseCookie quoted cookie values', () => {
    const cookieString =
      'yummy_cookie="choco"; tasty_cookie = " strawberry " ; best_cookie="%20sugar%20";'
    const cookie: Cookie = parseCookie(cookieString)
    expect(cookie['yummy_cookie']).toBe('choco')
    expect(cookie['tasty_cookie']).toBe(' strawberry ')
    expect(cookie['best_cookie']).toBe(' sugar ')
  })

  it('Should parseCookie an empty quoted cookie value', () => {
    expect(parseCookie('foo=""')).toEqual({ foo: '' })
  })

  it('Should not accept a lone double quote as a cookie value', () => {
    expect(parseCookie('foo="')).toEqual({})
    expect(parseCookie('foo="; bar=baz')).toEqual({ bar: 'baz' })
  })

  it('Should not throw a URIError when parsing an invalid string', () => {
    const cookieString = 'yummy_cookie="choco%2";'
    const cookie: Cookie = parseCookie(cookieString)
    expect(cookie['yummy_cookie']).toBe('choco%2')
  })

  it('Should parseCookie empty cookies', () => {
    const cookie: Cookie = parseCookie('')
    expect(Object.keys(cookie).length).toBe(0)
  })

  it('Should parseCookie one cookie specified by name', () => {
    const cookieString = 'yummy_cookie=choco; tasty_cookie = strawberry '
    const cookie: Cookie = parseCookie(cookieString, 'yummy_cookie')
    expect(cookie['yummy_cookie']).toBe('choco')
    expect(cookie['tasty_cookie']).toBeUndefined()
  })

  it('Should parseCookie one cookie specified by name even if it is not found', () => {
    const cookieString = 'yummy_cookie=choco; tasty_cookie = strawberry '
    const cookie: Cookie = parseCookie(cookieString, 'no_such_cookie')
    expect(cookie['yummy_cookie']).toBeUndefined()
    expect(cookie['tasty_cookie']).toBeUndefined()
    expect(cookie['no_such_cookie']).toBeUndefined()
  })

  it('Should parseCookie cookies with no value', () => {
    const cookieString = 'yummy_cookie=; tasty_cookie = ; best_cookie= ; last_cookie=""'
    const cookie: Cookie = parseCookie(cookieString)
    expect(cookie['yummy_cookie']).toBe('')
    expect(cookie['tasty_cookie']).toBe('')
    expect(cookie['best_cookie']).toBe('')
    expect(cookie['last_cookie']).toBe('')
  })

  it('Should parseCookie cookies but not process signed cookies', () => {
    // also contains another cookie with a '.' in its value to test it is not misinterpreted as signed cookie
    const cookieString =
      'yummy_cookie=choco; tasty_cookie = strawberry.I9qAeGQOvWjCEJgRPmrw90JjYpnnX2C9zoOiGSxh1Ig%3D; great_cookie=rating3.5; best_cookie=sugar.valueShapedLikeASignatureButIsNotASignature%3D'
    const cookie: Cookie = parseCookie(cookieString)
    expect(cookie['yummy_cookie']).toBe('choco')
    expect(cookie['tasty_cookie']).toBe('strawberry.I9qAeGQOvWjCEJgRPmrw90JjYpnnX2C9zoOiGSxh1Ig=')
    expect(cookie['great_cookie']).toBe('rating3.5')
    expect(cookie['best_cookie']).toBe('sugar.valueShapedLikeASignatureButIsNotASignature=')
  })

  it('Should ignore invalid cookie names', () => {
    const cookieString = 'yummy_cookie=choco; tasty cookie=strawberry; best_cookie\\=sugar; =ng'
    const cookie: Cookie = parseCookie(cookieString)
    expect(cookie['yummy_cookie']).toBe('choco')
    expect(cookie['tasty cookie']).toBeUndefined()
    expect(cookie['best_cookie\\']).toBeUndefined()
    expect(cookie['']).toBeUndefined()
  })

  it('Should parseCookie cookies whose names are not RFC 6265 tokens', () => {
    const cookieString =
      'paraglide:lang=en; CognitoIdentityServiceProvider.abc.user@example.com.idToken=token; round(brackets)=ok; square[brackets]=ok; curly{brackets}=ok'
    const cookie: Cookie = parseCookie(cookieString)
    expect(cookie['paraglide:lang']).toBe('en')
    expect(cookie['CognitoIdentityServiceProvider.abc.user@example.com.idToken']).toBe('token')
    expect(cookie['round(brackets)']).toBe('ok')
    expect(cookie['square[brackets]']).toBe('ok')
    expect(cookie['curly{brackets}']).toBe('ok')
  })

  it('Should parseCookie one cookie specified by a name that is not an RFC 6265 token', () => {
    const cookieString = 'paraglide:lang=en; test=ok'
    const cookie: Cookie = parseCookie(cookieString, 'paraglide:lang')
    expect(cookie['paraglide:lang']).toBe('en')
    expect(cookie['test']).toBeUndefined()
  })

  it('Should ignore cookie names containing non-ASCII or control characters', () => {
    const cookieString = 'yummy_cookie=choco; クッキー=strawberry; bad\x01name=sugar'
    const cookie: Cookie = parseCookie(cookieString)
    expect(cookie['yummy_cookie']).toBe('choco')
    expect(cookie['クッキー']).toBeUndefined()
    expect(cookie['bad\x01name']).toBeUndefined()
  })

  it('Should ignore invalid cookie values', () => {
    const cookieString = 'yummy_cookie=choco\\nchip; tasty_cookie=strawberry; best_cookie="sugar'
    const cookie: Cookie = parseCookie(cookieString)
    expect(cookie['yummy_cookie']).toBeUndefined()
    expect(cookie['tasty_cookie']).toBe('strawberry')
    expect(cookie['best_cookie\\']).toBeUndefined()
  })

  it('Should ignore NBSP-prefixed cookie names when parsing one cookie by name', () => {
    const cookieString = '\u00a0dummy-cookie=evil; dummy-cookie=victim'
    const cookie: Cookie = parseCookie(cookieString, 'dummy-cookie')
    expect(cookie['dummy-cookie']).toBe('victim')
  })

  it('Should not collapse NBSP-prefixed cookie names when parsing all cookies', () => {
    const cookieString = 'dummy-cookie=victim; \u00a0dummy-cookie=evil'
    const cookie: Cookie = parseCookie(cookieString)
    expect(cookie['dummy-cookie']).toBe('victim')
    expect(cookie['\u00a0dummy-cookie']).toBeUndefined()
  })

  it('Should return the first value for duplicate cookie names', () => {
    const cookieString = 'a=first; a=last'
    const cookie: Cookie = parseCookie(cookieString)
    expect(cookie['a']).toBe('first')
  })

  it('Should return the first value for duplicate cookie names when parsed by name', () => {
    const cookieString = 'a=first; a=last'
    const cookie: Cookie = parseCookie(cookieString, 'a')
    expect(cookie['a']).toBe('first')
  })

  it('Should return consistent values between parseCookie() and parseCookie(name) for duplicates', () => {
    const cookieString = 'session=legit; other=x; session=evil'
    expect(parseCookie(cookieString)['session']).toBe(
      parseCookie(cookieString, 'session')['session']
    )
  })

  it('Should parseCookie cookies whose names collide with Object.prototype properties', () => {
    const cookieString = 'toString=foo; hasOwnProperty=bar; constructor=baz'
    const cookie: Cookie = parseCookie(cookieString)
    expect(cookie['toString']).toBe('foo')
    expect(cookie['hasOwnProperty']).toBe('bar')
    expect(cookie['constructor']).toBe('baz')
  })

  it('Should parseCookie a cookie whose name collides with Object.prototype when parsed by name', () => {
    const cookieString = 'toString=foo'
    const cookie: Cookie = parseCookie(cookieString, 'toString')
    expect(cookie['toString']).toBe('foo')
  })

  it('Should keep first-wins behavior for cookies whose names collide with Object.prototype', () => {
    const cookieString = 'toString=first; toString=last'
    const cookie: Cookie = parseCookie(cookieString)
    expect(cookie['toString']).toBe('first')
  })

  it('Should parseCookie signed cookies', async () => {
    const secret = 'secret ingredient'
    const cookieString =
      'yummy_cookie=choco.2z3aOgAvZ0pZ3ia0wZKk2RCKTlIO0d%2FSG%2Ffmk%2BM0D5I%3D; tasty_cookie = strawberry.Grgp3bYoTMvy1fGZsiWvxpW73b8RNTOSykLngIMZZfY%3D'
    const cookie: SignedCookie = await parseSignedCookie(cookieString, secret)
    expect(cookie['yummy_cookie']).toBe('choco')
    expect(cookie['tasty_cookie']).toBe('strawberry')
  })

  it('Should parseCookie signed cookies with binary secret', async () => {
    const secret = new Uint8Array([
      172, 142, 204, 63, 210, 136, 58, 143, 25, 18, 159, 16, 161, 34, 94,
    ])
    const cookieString =
      'yummy_cookie=choco.fRw%2FQF4%2B2cE%2BtSO9OYvN7VTlzsjb4pntE7G7GQxpWEY%3D; tasty_cookie = strawberry.7ewW2JTtjCn20wXtJwOtiJkx7RSFXvDKyy3ehluozhs%3D'
    const cookie: SignedCookie = await parseSignedCookie(cookieString, secret)
    expect(cookie['yummy_cookie']).toBe('choco')
    expect(cookie['tasty_cookie']).toBe('strawberry')
  })

  it('Should parseCookie signed cookies containing the signature separator', async () => {
    const secret = 'secret ingredient'
    const cookieString =
      'yummy_cookie=choco.chip.H5cNZKLOpyB%2ByV%2FG%2Fw1mnfey%2FW7XU7eeMW3fJ7SbBU8%3D'
    const cookie: SignedCookie = await parseSignedCookie(cookieString, secret)
    expect(cookie['yummy_cookie']).toBe('choco.chip')
  })

  it('Should parseCookie signed cookies and return "false" for wrong signature', async () => {
    const secret = 'secret ingredient'
    // tasty_cookie has invalid signature
    const cookieString =
      'yummy_cookie=choco.2z3aOgAvZ0pZ3ia0wZKk2RCKTlIO0d%2FSG%2Ffmk%2BM0D5I%3D; tasty_cookie = strawberry.LAa7RX43t2vCrLNcKmNG65H41OkyV02sraRPuY5RuVg%3D'
    const cookie: SignedCookie = await parseSignedCookie(cookieString, secret)
    expect(cookie['yummy_cookie']).toBe('choco')
    expect(cookie['tasty_cookie']).toBe(false)
  })

  it('Should parseCookie signed cookie with empty string value', async () => {
    const secret = 'secret ingredient'
    const cookieString = await serializeSignedCookie('empty_cookie', '', secret)
    const cookie: SignedCookie = await parseSignedCookie(cookieString, secret)
    expect(cookie['empty_cookie']).toBe('')
  })

  it('Should parseCookie signed cookies and return "false" for corrupt signature', async () => {
    const secret = 'secret ingredient'
    // yummy_cookie has corrupt signature (i.e. invalid base64 encoding)
    // best_cookie has a shape that matches the signature format but isn't actually a signature
    const cookieString =
      'yummy_cookie=choco.?dFR2rBpS1GsHfGlUiYyMIdqxqwuEgplyQIgTJgpGWY%3D; tasty_cookie = strawberry.Grgp3bYoTMvy1fGZsiWvxpW73b8RNTOSykLngIMZZfY%3D; best_cookie=sugar.valueShapedLikeASignatureButIsNotASignature%3D'
    const cookie: SignedCookie = await parseSignedCookie(cookieString, secret)
    expect(cookie['yummy_cookie']).toBe(false)
    expect(cookie['tasty_cookie']).toBe('strawberry')
    expect(cookie['best_cookie']).toBe(false)
  })

  it('Should parseCookie one signed cookie specified by name', async () => {
    const secret = 'secret ingredient'
    const cookieString =
      'yummy_cookie=choco.2z3aOgAvZ0pZ3ia0wZKk2RCKTlIO0d%2FSG%2Ffmk%2BM0D5I%3D; tasty_cookie = strawberry.Grgp3bYoTMvy1fGZsiWvxpW73b8RNTOSykLngIMZZfY%3D'
    const cookie: SignedCookie = await parseSignedCookie(cookieString, secret, 'tasty_cookie')
    expect(cookie['yummy_cookie']).toBeUndefined()
    expect(cookie['tasty_cookie']).toBe('strawberry')
  })

  it('Should parseCookie one signed cookie specified by name and return "false" for wrong signature', async () => {
    const secret = 'secret ingredient'
    // tasty_cookie has invalid signature
    const cookieString =
      'yummy_cookie=choco.2z3aOgAvZ0pZ3ia0wZKk2RCKTlIO0d%2FSG%2Ffmk%2BM0D5I%3D; tasty_cookie = strawberry.LAa7RX43t2vCrLNcKmNG65H41OkyV02sraRPuY5RuVg%3D'
    const cookie: SignedCookie = await parseSignedCookie(cookieString, secret, 'tasty_cookie')
    expect(cookie['yummy_cookie']).toBeUndefined()
    expect(cookie['tasty_cookie']).toBe(false)
  })

  it('Should parseCookie signed cookies and ignore regular cookies', async () => {
    const secret = 'secret ingredient'
    // also contains another cookie with a '.' in its value to test it is not misinterpreted as signed cookie
    const cookieString =
      'yummy_cookie=choco; tasty_cookie = strawberry.Grgp3bYoTMvy1fGZsiWvxpW73b8RNTOSykLngIMZZfY%3D; great_cookie=rating3.5'
    const cookie: SignedCookie = await parseSignedCookie(cookieString, secret)
    expect(cookie['yummy_cookie']).toBeUndefined()
    expect(cookie['tasty_cookie']).toBe('strawberry')
    expect(cookie['great_cookie']).toBeUndefined()
  })

  it('Should ignore NBSP-prefixed signed cookie names when parsing one cookie by name', async () => {
    const secret = 'secret ingredient'
    const cookieString =
      '\u00a0dummy-cookie=evil.UdFR2rBpS1GsHfGlUiYyMIdqxqwuEgplyQIgTJgpGWY%3D; dummy-cookie=choco.RVaJ3JHEvFgd9bQehBXutQCLWZ42zKWiCbqQl5WRVno%3D'
    const cookie: SignedCookie = await parseSignedCookie(cookieString, secret, 'dummy-cookie')
    expect(cookie['dummy-cookie']).toBe('choco')
  })

  it('Should return the first signed cookie when there are duplicate names', async () => {
    const secret = 'secret ingredient'
    const cookieString =
      'yummy_cookie=choco.2z3aOgAvZ0pZ3ia0wZKk2RCKTlIO0d%2FSG%2Ffmk%2BM0D5I%3D; yummy_cookie=strawberry.FOK96hHZ8wTWeZN8yl8dbHk7RVEGN3kffGV2rW3gDuU%3D'
    const cookie: SignedCookie = await parseSignedCookie(cookieString, secret)
    expect(cookie['yummy_cookie']).toBe('choco')
  })

  it('Should parseCookie signed cookies whose names collide with Object.prototype properties', async () => {
    const secret = 'secret ingredient'
    const cookieString = 'toString=choco.SxRA%2FSP%2Be%2FohZrxvP8QuYVa%2Fb5cAjlDwrLpAV7lqQ80%3D'
    const cookie: SignedCookie = await parseSignedCookie(cookieString, secret)
    expect(cookie['toString']).toBe('choco')
  })

  it('Should return "false" for a value signed under a different cookie name', async () => {
    const secret = 'secret ingredient'
    const signed = await serializeSignedCookie('theme', 'admin', secret)
    const cookieString = signed.split(';')[0].replace(/^theme=/, 'session=')
    const cookie: SignedCookie = await parseSignedCookie(cookieString, secret)
    expect(cookie['session']).toBe(false)
  })

  it('Should return "false" for a value signed under a name that ends where the value starts', async () => {
    const secret = 'secret ingredient'
    const signed = await serializeSignedCookie('a', 'b=c', secret)
    const signature = signed.split('.').pop()
    const cookie: SignedCookie = await parseSignedCookie(
      `a=b%3Dc.${signature}; b=c.${signature}`,
      secret
    )
    expect(cookie['a']).toBe('b=c')
    expect(cookie['b']).toBe(false)
  })

  it('Should return "false" for a signature made by signing a plain string', async () => {
    const secret = 'secret ingredient'
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    )
    // v4 signed only the value, so a v4 application could sign these strings as a cookie value
    for (const signedString of ['admin', 'session=admin', '\u00ffsession=admin']) {
      const signature = btoa(
        String.fromCharCode(
          ...new Uint8Array(
            await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signedString))
          )
        )
      )
      const cookie: SignedCookie = await parseSignedCookie(
        `session=admin.${encodeURIComponent(signature)}`,
        secret
      )
      expect(cookie['session']).toBe(false)
    }
  })

  it('Should return "false" for a signature spelled differently than serializeSignedCookie() spells it', async () => {
    const secret = 'secret ingredient'
    const base64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
    const signature = decodeURIComponent(
      (await serializeSignedCookie('session', 'admin', secret)).split(';')[0].split('.').pop()!
    )
    const lastIndex = base64.indexOf(signature[42])
    for (let i = 1; i < 4; i++) {
      const variant = `${signature.slice(0, 42)}${base64[lastIndex + i]}=`
      const cookieString = `session=admin.${encodeURIComponent(variant)}`
      expect((await parseSignedCookie(cookieString, secret))['session']).toBe(false)
      expect((await parseSignedCookie(cookieString, secret, 'session'))['session']).toBe(false)
    }
    const cookieString = `session=admin.${encodeURIComponent(signature)}`
    expect((await parseSignedCookie(cookieString, secret))['session']).toBe('admin')
    expect((await parseSignedCookie(cookieString, secret, 'session'))['session']).toBe('admin')
  })
})

describe('Set cookie', () => {
  it('Should serializeCookie cookie', () => {
    const serialized = serializeCookie('delicious_cookie', 'macha')
    expect(serialized).toBe('delicious_cookie=macha')
  })

  it('Should serializeCookie cookie with all options', () => {
    const serialized = serializeCookie('__Secure-great_cookie', 'banana', {
      path: '/',
      secure: true,
      domain: 'example.com',
      httpOnly: true,
      maxAge: 1000,
      expires: new Date(Date.UTC(2000, 11, 24, 10, 30, 59, 900)),
      sameSite: 'Strict',
      priority: 'High',
      partitioned: true,
    })
    expect(serialized).toBe(
      '__Secure-great_cookie=banana; Max-Age=1000; Domain=example.com; Path=/; Expires=Sun, 24 Dec 2000 10:30:59 GMT; HttpOnly; Secure; SameSite=Strict; Priority=High; Partitioned'
    )
  })

  it('Should serializeCookie __Host- cookie with all valid options', () => {
    const serialized = serializeCookie('__Host-great_cookie', 'banana', {
      path: '/',
      secure: true,
      httpOnly: true,
      maxAge: 1000,
      expires: new Date(Date.UTC(2000, 11, 24, 10, 30, 59, 900)),
      sameSite: 'Strict',
      priority: 'High',
      partitioned: true,
    })
    expect(serialized).toBe(
      '__Host-great_cookie=banana; Max-Age=1000; Path=/; Expires=Sun, 24 Dec 2000 10:30:59 GMT; HttpOnly; Secure; SameSite=Strict; Priority=High; Partitioned'
    )
  })

  it('Should serializeCookie a signed cookie', async () => {
    const secret = 'secret chocolate chips'
    const serialized = await serializeSignedCookie('delicious_cookie', 'macha', secret)
    expect(serialized).toBe(
      'delicious_cookie=macha.%2BiQM5i0odC9Ea6i1hjL13D9QY9ZZDyhVoTCTwFE2JGY%3D'
    )
  })

  it('Should serializeCookie signed cookie with all options', async () => {
    const secret = 'secret chocolate chips'
    const serialized = await serializeSignedCookie('great_cookie', 'banana', secret, {
      path: '/',
      secure: true,
      domain: 'example.com',
      httpOnly: true,
      maxAge: 1000,
      expires: new Date(Date.UTC(2000, 11, 24, 10, 30, 59, 900)),
      sameSite: 'Strict',
      priority: 'High',
      partitioned: true,
    })
    expect(serialized).toBe(
      'great_cookie=banana.LrPSfwIoqrcF%2FfWHJsdx458dJB7f5qFsZMa5Aietgjw%3D; Max-Age=1000; Domain=example.com; Path=/; Expires=Sun, 24 Dec 2000 10:30:59 GMT; HttpOnly; Secure; SameSite=Strict; Priority=High; Partitioned'
    )
  })

  it('Should serializeCookie cookie with maxAge is 0', () => {
    const serialized = serializeCookie('great_cookie', 'banana', {
      maxAge: 0,
    })
    expect(serialized).toBe('great_cookie=banana; Max-Age=0')
  })

  it('Should serializeCookie cookie with maxAge is -1', () => {
    const serialized = serializeCookie('great_cookie', 'banana', {
      maxAge: -1,
    })
    expect(serialized).toBe('great_cookie=banana')
  })

  it('Should check the __Secure- and __Host- prefixes case-insensitively', () => {
    expect(() => serializeCookie('__secure-sid', 'v')).toThrowError(
      '__Secure- Cookie must have Secure attributes'
    )
    expect(() => serializeCookie('__host-sid', 'v')).toThrowError(
      '__Host- Cookie must have Secure attributes'
    )
    expect(() =>
      // @ts-expect-error __Host- cookies must not have domain
      serializeCookie('__HOST-sid', 'v', { secure: true, path: '/', domain: 'a.b' })
    ).toThrowError('__Host- Cookie must not have Domain attributes')
    expect(serializeCookie('__host-sid', 'v', { secure: true, path: '/' })).toBe(
      '__host-sid=v; Path=/; Secure'
    )
  })

  it('Should type the __Secure- and __Host- prefixes case-insensitively', () => {
    // @ts-expect-error __Secure- cookies require secure
    expect(() => serializeCookie('__secure-sid', 'v', { path: '/' })).toThrowError()
    // @ts-expect-error __Secure- cookies require secure
    expect(() => serializeCookie('__SECURE-sid', 'v', { path: '/' })).toThrowError()
    // @ts-expect-error __Host- cookies require path /
    expect(() => serializeCookie('__host-sid', 'v', { secure: true, path: '/a' })).toThrowError()
    expect(serializeCookie('__Secure-sid', 'v', { secure: true })).toBe('__Secure-sid=v; Secure')
    expect(serializeCookie('sid' as string, 'v', { domain: 'a.b' })).toBe('sid=v; Domain=a.b')
  })

  it('Should throw Error cookie with maxAge grater than 400days', () => {
    expect(() => {
      serializeCookie('great_cookie', 'banana', {
        maxAge: 3600 * 24 * 401,
      })
    }).toThrowError(
      'Cookies Max-Age SHOULD NOT be greater than 400 days (34560000 seconds) in duration.'
    )
  })

  it('Should throw Error cookie with expires grater than 400days', () => {
    const now = Date.now()
    const day401 = new Date(now + 1000 * 3600 * 24 * 401)
    expect(() => {
      serializeCookie('great_cookie', 'banana', {
        expires: day401,
      })
    }).toThrowError(
      'Cookies Expires SHOULD NOT be greater than 400 days (34560000 seconds) in the future.'
    )
  })

  it('Should throw Error Partitioned cookie without Secure attributes', () => {
    expect(() => {
      serializeCookie('great_cookie', 'banana', {
        partitioned: true,
      })
    }).toThrowError('Partitioned Cookie must have Secure attributes')
  })

  it('Should throw Error cookie with domain, path, sameSite, or priority containing ";", "\\r", or "\\n"', () => {
    // domain
    expect(() => {
      serializeCookie('great_cookie', 'banana', { domain: 'example.com;evil' })
    }).toThrowError('domain must not contain ";", "\\r", or "\\n"')
    expect(() => {
      serializeCookie('great_cookie', 'banana', { domain: 'example.com\revil' })
    }).toThrowError('domain must not contain ";", "\\r", or "\\n"')
    expect(() => {
      serializeCookie('great_cookie', 'banana', { domain: 'example.com\nevil' })
    }).toThrowError('domain must not contain ";", "\\r", or "\\n"')

    // path
    expect(() => {
      serializeCookie('great_cookie', 'banana', { path: '/;evil' })
    }).toThrowError('path must not contain ";", "\\r", or "\\n"')
    expect(() => {
      serializeCookie('great_cookie', 'banana', { path: '/\revil' })
    }).toThrowError('path must not contain ";", "\\r", or "\\n"')
    expect(() => {
      serializeCookie('great_cookie', 'banana', { path: '/\nevil' })
    }).toThrowError('path must not contain ";", "\\r", or "\\n"')

    // sameSite
    expect(() => {
      serializeCookie('great_cookie', 'banana', { sameSite: 'Strict;evil' as 'Strict' })
    }).toThrowError('sameSite must not contain ";", "\\r", or "\\n"')
    expect(() => {
      serializeCookie('great_cookie', 'banana', { sameSite: 'Strict\revil' as 'Strict' })
    }).toThrowError('sameSite must not contain ";", "\\r", or "\\n"')
    expect(() => {
      serializeCookie('great_cookie', 'banana', { sameSite: 'Strict\nevil' as 'Strict' })
    }).toThrowError('sameSite must not contain ";", "\\r", or "\\n"')

    // priority
    expect(() => {
      serializeCookie('great_cookie', 'banana', { priority: 'High;evil' as 'High' })
    }).toThrowError('priority must not contain ";", "\\r", or "\\n"')
    expect(() => {
      serializeCookie('great_cookie', 'banana', { priority: 'High\revil' as 'High' })
    }).toThrowError('priority must not contain ";", "\\r", or "\\n"')
    expect(() => {
      serializeCookie('great_cookie', 'banana', { priority: 'High\nevil' as 'High' })
    }).toThrowError('priority must not contain ";", "\\r", or "\\n"')
  })

  it('Should throw Error for invalid cookie name', () => {
    expect(() => {
      serializeCookie('legit\r\nX-Injected: evil', 'value')
    }).toThrowError('Invalid cookie name')
    expect(() => {
      serializeCookie('bad;name', 'value')
    }).toThrowError('Invalid cookie name')
    expect(() => {
      serializeCookie('bad=name', 'value')
    }).toThrowError('Invalid cookie name')
  })

  it('Should serializeCookie cookie with lowercase priority values', () => {
    const lowSerialized = serializeCookie('test_cookie', 'value', {
      priority: 'low',
    })
    expect(lowSerialized).toBe('test_cookie=value; Priority=Low')

    const mediumSerialized = serializeCookie('test_cookie', 'value', {
      priority: 'medium',
    })
    expect(mediumSerialized).toBe('test_cookie=value; Priority=Medium')

    const highSerialized = serializeCookie('test_cookie', 'value', {
      priority: 'high',
    })
    expect(highSerialized).toBe('test_cookie=value; Priority=High')
  })
})
