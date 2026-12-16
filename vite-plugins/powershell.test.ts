import { beforeEach, describe, expect, it, vi } from 'vitest'

const execFileMock = vi.hoisted(() => vi.fn())
const writeFileMock = vi.hoisted(() => vi.fn())
const readFileMock = vi.hoisted(() => vi.fn())
const unlinkMock = vi.hoisted(() => vi.fn())

vi.mock('node:child_process', () => ({
  execFile: execFileMock,
}))

vi.mock('node:fs/promises', () => ({
  writeFile: writeFileMock,
  readFile: readFileMock,
  unlink: unlinkMock,
}))

import {
  escapePowerShellSingleQuoted,
  isCommandUnavailableError,
  runElevatedPowerShellScript,
  runPowerShellEncoded,
  safeUnlink,
} from './powershell.ts'

function mockExecFileSuccess(stdout: string): void {
  execFileMock.mockImplementation(
    (
      _cmd: string,
      _args: string[],
      _opts: unknown,
      cb: (err: Error | null, res: { stdout: string; stderr: string }) => void,
    ) => {
      cb(null, { stdout, stderr: '' })
    },
  )
}

describe('powershell helpers', () => {
  beforeEach(() => {
    execFileMock.mockReset()
    writeFileMock.mockReset().mockResolvedValue(undefined)
    readFileMock.mockReset()
    unlinkMock.mockReset().mockResolvedValue(undefined)
  })

  it('escapes single quotes for PowerShell single-quoted literals', () => {
    expect(escapePowerShellSingleQuoted("C:\\Users\\O'Brien\\out.json")).toBe(
      "C:\\Users\\O''Brien\\out.json",
    )
  })

  it('distinguishes missing binaries from arbitrary file ENOENT errors', () => {
    expect(isCommandUnavailableError('powershell.exe not found (ENOENT)')).toBe(true)
    expect(isCommandUnavailableError('certutil not found (ENOENT)')).toBe(true)
    expect(isCommandUnavailableError('spawn powershell.exe ENOENT')).toBe(true)
    expect(isCommandUnavailableError('spawn certutil.exe ENOENT')).toBe(true)

    if (process.platform === 'win32') {
      expect(
        isCommandUnavailableError("ENOENT: no such file or directory, open 'C:\\temp\\out.json'"),
      ).toBe(false)
      expect(isCommandUnavailableError('Access was denied')).toBe(false)
    }
  })

  it('ignores unlink failures cleanly in safeUnlink', async () => {
    unlinkMock.mockRejectedValueOnce(new Error('ENOENT'))
    await expect(safeUnlink('missing.tmp')).resolves.toBeUndefined()
  })

  it('encodes UTF-16LE Base64 commands and strips UTF-8 BOM in runPowerShellEncoded', async () => {
    if (process.platform !== 'win32') {
      await expect(runPowerShellEncoded('Get-Date')).rejects.toThrow(/powershell\.exe not found/i)
      return
    }

    mockExecFileSuccess('\uFEFF  {"ok":true}  ')
    const out = await runPowerShellEncoded('Write-Output "ok"', 12_000)

    expect(out).toBe('{"ok":true}')
    expect(execFileMock).toHaveBeenCalledTimes(1)
    const [bin, args, opts] = execFileMock.mock.calls[0] as [
      string,
      string[],
      { timeout: number; windowsHide: boolean },
    ]
    expect(bin).toBe('powershell.exe')
    expect(args).toContain('-NonInteractive')
    expect(args).toContain('-EncodedCommand')
    const decoded = Buffer.from(args[args.indexOf('-EncodedCommand') + 1], 'base64').toString(
      'utf16le',
    )
    expect(decoded).toContain('[Console]::OutputEncoding = [System.Text.Encoding]::UTF8')
    expect(decoded).toContain('Write-Output "ok"')
    expect(opts.timeout).toBe(12_000)
    expect(opts.windowsHide).toBe(true)
  })

  it('writes restricted temp script, runs elevated launcher, strips BOM, and cleans temp files', async () => {
    if (process.platform !== 'win32') {
      await expect(
        runElevatedPowerShellScript({ prefix: 'demo', buildScript: () => '' }),
      ).rejects.toThrow(/powershell\.exe not found/i)
      return
    }

    mockExecFileSuccess('')
    readFileMock.mockResolvedValueOnce('\uFEFF{"PK":"AQID"}')

    const out = await runElevatedPowerShellScript({
      prefix: 'bad prefix!@#',
      outputExtension: 'json',
      buildScript: (escapedOutPath) => `Write-Output '${escapedOutPath}'`,
    })

    expect(out).toBe('{"PK":"AQID"}')
    expect(writeFileMock).toHaveBeenCalledWith(
      expect.stringMatching(/ps_elevated_get_.*\.ps1$/),
      expect.stringContaining('ps_elevated_out_'),
      { encoding: 'utf8', mode: 0o600 },
    )
    expect(unlinkMock).toHaveBeenCalledTimes(2)
  })

  it('maps missing elevated output file (ENOENT) to a non-ENOENT elevation error and cleans up', async () => {
    if (process.platform !== 'win32') {
      return
    }

    mockExecFileSuccess('')
    const enoent = Object.assign(new Error('ENOENT: missing out file'), { code: 'ENOENT' })
    readFileMock.mockRejectedValueOnce(enoent)

    await expect(
      runElevatedPowerShellScript({
        prefix: 'sb',
        buildScript: () => 'exit 1',
      }),
    ).rejects.toThrow(/did not produce output/)
    expect(unlinkMock).toHaveBeenCalledTimes(2)
  })
})
