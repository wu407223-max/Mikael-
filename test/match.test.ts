import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { countries } from '../src/data/countries/index.ts'
import { provinces } from '../src/data/provinces.ts'
import { isCountryNameCorrect, isProvinceNameCorrect, judgeProvinceBoth } from '../src/data/quiz.ts'

const byId = Object.fromEntries(countries.map((country) => [country.id, country]))
const province = (short: string) => provinces.find((item) => item.short === short)!

describe('世界国家模糊匹配', () => {
  it('接受官方全称、通称和习见别称', () => {
    assert.equal(isCountryNameCorrect(byId.CHN, '中国'), true)
    assert.equal(isCountryNameCorrect(byId.CHN, '中华人民共和国'), true)
    assert.equal(isCountryNameCorrect(byId.CHN, '中華人民共和國'), true)
    assert.equal(isCountryNameCorrect(byId.GBR, '英国'), true)
    assert.equal(isCountryNameCorrect(byId.GBR, '大不列颠及北爱尔兰联合王国'), true)
    assert.equal(isCountryNameCorrect(byId.USA, '美利坚合众国'), true)
    assert.equal(isCountryNameCorrect(byId.KOR, '大韩民国'), true)
    assert.equal(isCountryNameCorrect(byId.KOR, '南韩'), true)
    assert.equal(isCountryNameCorrect(byId.PRK, '朝鲜民主主义人民共和国'), true)
    assert.equal(isCountryNameCorrect(byId.RUS, '俄罗斯联邦'), true)
    assert.equal(isCountryNameCorrect(byId.RUS, '俄国'), true)
  })

  it('不把相邻国名当成同一个国家', () => {
    assert.equal(isCountryNameCorrect(byId.NER, '尼日利亚'), false)
    assert.equal(isCountryNameCorrect(byId.NGA, '尼日尔'), false)
    assert.equal(isCountryNameCorrect(byId.IND, '印度尼西亚'), false)
    assert.equal(isCountryNameCorrect(byId.IDN, '印度'), false)
    assert.equal(isCountryNameCorrect(byId.GIN, '几内亚比绍'), false)
    assert.equal(isCountryNameCorrect(byId.GNB, '几内亚'), false)
    assert.equal(isCountryNameCorrect(byId.SDN, '南苏丹'), false)
    assert.equal(isCountryNameCorrect(byId.SSD, '苏丹'), false)
    assert.equal(isCountryNameCorrect(byId.COG, '刚果'), false)
    assert.equal(isCountryNameCorrect(byId.COD, '刚果'), false)
    assert.equal(isCountryNameCorrect(byId.COG, '刚果（布）'), true)
    assert.equal(isCountryNameCorrect(byId.COD, '刚果（金）'), true)
    assert.equal(isCountryNameCorrect(byId.CHN, '中'), false)
    assert.equal(isCountryNameCorrect(byId.MNG, '内蒙古'), false)
  })
})

describe('中国省级行政区', () => {
  it('名称模式接受全称和通称', () => {
    assert.equal(provinces.length, 34)
    assert.equal(isProvinceNameCorrect(province('广东'), '广东'), true)
    assert.equal(isProvinceNameCorrect(province('广东'), '广东省'), true)
    assert.equal(isProvinceNameCorrect(province('内蒙古'), '内蒙古自治区'), true)
    assert.equal(isProvinceNameCorrect(province('内蒙古'), '内蒙'), true)
    assert.equal(isProvinceNameCorrect(province('内蒙古'), '蒙古'), false)
    assert.equal(isProvinceNameCorrect(province('北京'), '北京市'), true)
    assert.equal(isProvinceNameCorrect(province('香港'), '香港特别行政区'), true)
    assert.equal(isProvinceNameCorrect(province('香港'), '香港特區'), true)
  })

  it('简称和省会必须同时正确', () => {
    assert.deepEqual(judgeProvinceBoth(province('广东'), '粤', '广州市'), { abbrOk: true, capitalOk: true, ok: true })
    assert.equal(judgeProvinceBoth(province('广东'), '粤', '深圳').ok, false)
    assert.equal(judgeProvinceBoth(province('北京'), '京', '北京').ok, true)
    assert.equal(judgeProvinceBoth(province('内蒙古'), '蒙', '呼市').ok, true)
    assert.equal(judgeProvinceBoth(province('四川'), '蜀', '蓉').ok, true)
    assert.equal(judgeProvinceBoth(province('陕西'), '秦', '西安').ok, true)
    assert.equal(judgeProvinceBoth(province('陕西'), '晋', '西安').ok, false)
  })
})

describe('题库完整', () => {
  it('每个国家和地区都有七项资料', () => {
    assert.equal(countries.length, 195)
    for (const country of countries) {
      for (const value of Object.values(country.facts)) {
        assert.ok(value.length > 12, country.id)
      }
    }
    for (const item of provinces) {
      for (const value of Object.values(item.facts)) assert.ok(value.length > 12, item.id)
    }
  })
})
