
import axios from 'axios';

const campusShareApi = axios.create({
  baseURL: 'http://localhost:3000/api',
});

campusShareApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('campusshare_token');

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

export default campusShareApi;
