import {testStashSearch} from '../shared/searchQuery';

self.onmessage = ({data}: MessageEvent<{query: string; item: string}>) => {
  try {self.postMessage({result: testStashSearch(data.query, data.item)});}
  catch (error) {self.postMessage({error: error instanceof Error ? error.message : String(error)});}
};
