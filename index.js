const core = require('@actions/core')
const io = require('@actions/io')
const { exec } = require('@actions/exec')
const { https } = require('follow-redirects');
const path = require('path')

// Map Node's process.arch to the arch suffix used in carvel-dev/vendir release asset names
const ARCH_MAP = {
  x64: 'amd64',
  arm64: 'arm64',
}

const vendirAssetName = () => {
  const arch = ARCH_MAP[process.arch]
  if (!arch) {
    throw new Error(`Unsupported architecture: ${process.arch}`)
  }
  return `vendir-linux-${arch}`
}

const fetchReleases = async () => {
  const version = core.getInput('version')
  const versionPath = version == 'latest' ? 'latest' : `tags/${version}`
  const url = `https://api.github.com/repos/carvel-dev/vendir/releases/${versionPath}`
  core.info(`version path = ${versionPath}`)
  core.info(`URL = ${url}`)
  core.info(`Fetching Vendir release from ${url}`)

  let release

  try {
    release = JSON.parse(await get(url))
  } catch (error) {
    core.setFailed(
      `Failed to fetch releases from GitHub API, providing a token may help.\nError: ${error}`
    )
    return
  }

  const vendirAsset = release.assets.find(asset =>
    asset.name == vendirAssetName()
  )

  if (!vendirAsset) {
    core.setFailed(`No asset '${vendirAssetName()}' found in vendir release`)
    return
  }

  return vendirAsset.browser_download_url
}

const get = url => {
  return new Promise((resolve, reject) => {
    const headers = {
      'User-Agent': 'action-vendir Github action',
    }

    const token = core.getInput('token')

    if (token) {
      headers['Authorization'] = `token ${token}`
    }

    const request = https.get(url, { headers })

    request.on('response', res => {
      let data = ''

      res.on('data', chunk => {
        data += chunk
      })

      res.on('end', () => {
        if (res.statusCode == 200) {
          resolve(data)
        } else {
          reject(data)
        }
      })
    })

    request.on('error', err => {
      reject(err)
    })
  })
}

const run = async () => {
  const token = core.getInput('token')
  const locked = core.getInput('locked')
  const vendirFile = core.getInput('vendir_file')
  const workingDir = core.getInput('working_dir')
  const targetDir = core.getInput('target_dir')
  
  try {
    const url = await fetchReleases()
    if (!url) {
      // fetchReleases already reported the failure via core.setFailed
      return
    }
    const executableArgs = [url, token, locked, vendirFile, workingDir, targetDir]
    await exec(path.join(__dirname, 'execute-vendir.sh'), executableArgs)
  } catch (error) {
    core.setFailed(`Action failed with error: ${error}`)
  }
}

run()
