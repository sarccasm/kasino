const express = require('express');
const router = express.Router();
const CryptoJS = require('crypto-js');

const MERCHANT_ACCOUNT = 'my_p2p_casino_com';
const MERCHANT_DOMAIN = 'https://my-p2p-casino.com';
const MERCHANT_KEY = 'b6cd9c0ccfb7eb8a93043082d9c65a5f2e1be209';

router.post('/', (req, res) => {
  const { amount } = req.body;
  const orderReference = 'ORDER_' + Date.now();
  const orderDate = Math.floor(Date.now() / 1000);

  const data = {
    merchantAccount: MERCHANT_ACCOUNT,
    merchantDomainName: MERCHANT_DOMAIN,
    orderReference,
    orderDate,
    amount: +amount,
    currency: 'UAH',
    productName: ['Поповнення рахунку'],
    productCount: [1],
    productPrice: [+amount]
  };

  const signatureStr = [
    MERCHANT_ACCOUNT,
    MERCHANT_DOMAIN,
    orderReference,
    orderDate,
    +amount,
    'UAH',
    data.productName.join(','),
    data.productCount.join(','),
    data.productPrice.join(',')
  ].join(';');

  const signature = CryptoJS.MD5(signatureStr + MERCHANT_KEY).toString();

  res.json({ ...data, signature });
});

module.exports = router;

