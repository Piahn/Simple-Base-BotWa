const axios = require("axios");
const cheerio = require("cheerio");
const qs = require("querystring");

async function tiktok(url) {
  try {
    let basett = "https://www.tikwm.com";
    let respon = await axios.post(basett + '/api/', {}, {
      params: { url, count: 12, cursor: 0, web: 1, hd: 1 }
    }).then(r => r.data.data)
    let miku = {}
    if (respon.images) {
      miku[`slide`] = respon.images
      miku[`music`] = respon.music_info.play
    } else {
      miku[`hd`] = basett + respon.hdplay
      miku[`play`] = basett + respon.play
      miku[`music`] = respon.music_info.play
    }
    let data = {
      creator: respon.author.nickname,
      desc: respon.title,
      id: respon.id,
      data: miku
    }
    return {
      status: 200,
      developer: "Syarzz",
      data
    }
  } catch (e) {
    return {
      status: 500,
      developer: "Syarzz",
      data: "Can't Get Data"
    }
  }
}

async function facebook(url) {
  try {
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.5',
      'Accept-Encoding': 'gzip, deflate, br',
      'DNT': '1',
      'Connection': 'keep-alive',
      'Upgrade-Insecure-Requests': '1',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'none',
      'Cache-Control': 'max-age=0'
    };
    const html = (await axios.get(url, { headers })).data;
    const hd = html.match(/"browser_native_hd_url":"(.*?)"/)?.[1]?.replace(/\\\//g, "/") || null;
    const sd = html.match(/"browser_native_sd_url":"(.*?)"/)?.[1]?.replace(/\\\//g, "/") || null;
    return { status: "success", hd, sd };
  } catch (e) {
    return { status: "error", message: e.message };
  }
}

async function instagram(urls) {
  const [baseUrl, paramsString] = urls.split('?');
  const params = new URLSearchParams(paramsString || '');
  const url = baseUrl;
  const igsh = params.get('igsh') || '';
  let data = qs.stringify({
    'url': url,
    'igsh': igsh,
    'lang': 'en'
  });
  let da = []
  try {
    const api = await axios.request({
      method: 'POST',
      url: 'https://api.instasave.website/media',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Mobile Safari/537.36',
        'Content-Type': 'application/x-www-form-urlencoded',
        'origin': 'https://instasave.website',
        'referer': 'https://instasave.website/',
        'accept-language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
      },
      data: data
    })
    let cleanHtml = api.data
      .replace(/\\x20/g, ' ')
      .replace(/\\x22/g, '"')
      .replace(/\\"/g, '"');
    const $ = cheerio.load(cleanHtml);
    $('a').each((i, element) => {
       let link = $(element).attr('href');
       if (link && link.startsWith('http')) {
           da.push(link);
       }
    });
    return da
  } catch (error) {
    return da
  }
}

async function pindl(url) {
  try {
    const res = await axios.get(url, {
      headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X)" },
      maxRedirects: 5
    })
    const data = res.data;
    const video = data.match(/"contentUrl":"(https:\/\/v1\.pinimg\.com\/videos\/[^"]+\.mp4)"/)
    const image = data.match(/"imageSpec_736x":\{"url":"(https:\/\/i\.pinimg\.com\/736x\/[^"]+)"/) || data.match(/"imageSpec_564x":\{"url":"(https:\/\/i\.pinimg\.com\/564x\/[^"]+)"/)
    const title = data.match(/"name":"([^"]+)"/)
    const author = data.match(/"fullName":"([^"]+)".+?"username":"([^"]+)"/)
    return {
      status: true,
      type: video ? "video" : "image",
      title: title?.[1] || "-",
      author: author?.[1] || "-",
      username: author?.[2] || "-",
      media: video?.[1] || image?.[1] || "-",
    }
  } catch (e) {
    return { status: false, error: e.message }
  }
}

async function ytdl(link, type, quality) {
  return await axios.post("https://ytdl.zone.id/api/ytdl", {
    link,
    type,
    quality
  }, {
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36',
      'Referer': 'https://ytdl.zone.id/'
    }
  }).then(d => d.data)
}

async function ytdlV2(link) {
  const url = 'https://app.ytdown.to/proxy.php';
  const postData = new URLSearchParams();
  postData.append('url', link);

  const headers = {
    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    'Accept': '*/*',
    'X-Requested-With': 'XMLHttpRequest',
    'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36',
    'Referer': 'https://app.ytdown.to/id2/'
  };
  let { data } = await axios.post(url, postData.toString(), { headers })
  return data.api
}

async function ytdlKol(videoUrl) {
  const { data: html, headers } = await axios.get("https://kol.id/download-video/youtube");
  const match = html.match(/_token:\s*['"]([^'"]+)['"]/);
  const token = match ? match[1] : null;
  if (!token) throw new Error("Token not found");
  const setCookie = headers['set-cookie'] || [];
  const cookieHeader = setCookie
    .map(c => c.split(';')[0])
    .join('; ');

  const response = await axios.post(
    'https://kol.id/download-video/youtube',
    new URLSearchParams({
      url: videoUrl,
      _token: token
    }),
    {
      headers: {
        'accept': '*/*',
        'accept-language': 'ms-MY',
        'cache-control': 'no-cache',
        'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'origin': 'https://kol.id',
        'pragma': 'no-cache',
        cookie: cookieHeader,
        'referer': 'https://kol.id/download-video/youtube',
        'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Mobile Safari/537.36',
        'x-requested-with': 'XMLHttpRequest'
      }
    }
  );

  const $ = cheerio.load(response.data.html);

  const title = $('#title-content-here h2').text().trim();
  const thumbnail = $('#popupCover').attr('src');

  const channelText = $('.channel-info').clone().children().remove().end().text().trim();
  const avatar = $('.channel-info img').attr('src');
  const subscribers = $('.subscriber-info').text().replace(/[()]/g, '').trim();

  const duration = $('.time-details span')
    .filter((i, el) => $(el).text().includes('Duration'))
    .text()
    .replace('Duration:', '')
    .trim();

  const downloads = [];

  $('.dropdown-menu a, .growth-btn').each((i, el) => {
    const label = $(el).text().trim();
    const url = $(el).attr('href');
    if (!url) return;

    const itagMatch = url.match(/itag=(\d+)/);
    const mimeMatch = url.match(/mime=([^&]+)/);

    downloads.push({
      label,
      url: url.replace(/&amp;/g, '&'),
      itag: itagMatch ? itagMatch[1] : null,
      mime: mimeMatch ? decodeURIComponent(mimeMatch[1]) : null
    });
  });

  return {
    title,
    thumbnail,
    channel: {
      name: channelText,
      avatar,
      subscribers
    },
    duration,
    downloads
  };
}

module.exports = {
  facebook,
  tiktok,
  instagram,
  ytdl,
  ytdlV2,
  pindl,
  ytdlKol
};
